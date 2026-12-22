mod analysis_programs;
pub use analysis_programs::{
    AnalysisComponent, AnalysisProgram, AnalysisTool, AnalysisToolKind, LanguageSelector,
    ModelConsumer, ModelProvider, ModelStateBinding, PackagedLanguageServer,
};
mod language_authority;
pub mod language_catalog;
pub mod language_recipes;
pub use asterlyn_plugin_dependencies::PluginDependency;
use language_catalog::LanguageServerCatalog;
use language_recipes::LanguageServerRecipes;
use std::collections::{BTreeMap, BTreeSet};
use std::fmt;
use std::fs::{self, OpenOptions};
use std::io::{Cursor, Read, Write};
use std::path::{Component, Path};

use flate2::read::GzDecoder;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

mod tool_authority;

pub use tool_authority::{
    ProcessExecutableCandidate, ProcessQuery, ToolOperation, ToolOperationArgument,
    ToolOperationParameter,
};
use tool_authority::{validate_process_queries, validate_tool_operations};

pub const PACKAGE_SCHEMA_VERSION: u32 = 3;
pub const LEGACY_PACKAGE_SCHEMA_VERSION: u32 = 2;
pub const PACKAGE_ASSET_SUFFIX: &str = ".asterlyn-plugin.tgz";
pub const MAX_PACKAGE_BYTES: usize = 64 * 1024 * 1024;
pub const MAX_ARCHIVE_ENTRIES: usize = 2_048;
pub const MAX_EXPANDED_BYTES: u64 = 128 * 1024 * 1024;
pub const MAX_FILE_BYTES: u64 = 32 * 1024 * 1024;
pub const SUPPORTED_CAPABILITIES: &[&str] = &[
    "executionTargets",
    "notifications",
    "processQueries",
    "runConfigurations",
    "taskAuthorization",
    "taskCache",
    "tasks",
    "toolOperations",
    "workspaceCatalog",
    "workspaceState",
    "languageServices",
    "pluginDependencies",
    "workspaceModels",
    "packagedLanguageServices",
    "languageServerCatalog",
    "managedLanguageServers",
];
pub const SUPPORTED_PERMISSIONS: &[&str] = &[
    "host.execution-targets.read",
    "host.notifications.publish",
    "host.process.query",
    "host.tasks.cache",
    "host.tasks.discover",
    "host.tasks.execute",
    "host.tool.execute",
    "host.workspace.catalog.read",
    "host.workspace.state",
    "host.language-services.execute",
    "host.managed-language-servers.manage",
    "host.workspace-models.execute",
];
const MAX_MANIFEST_BYTES: usize = 1024 * 1024;
const MANIFEST_PATH: &str = "manifest.json";
const MAX_LOCALIZATION_CHARACTERS: usize = 262_144;
const MAX_LOCALIZATION_VALUE_CHARACTERS: usize = 4_096;
const MAX_SETTINGS: usize = 32;
const MAX_SETTING_OPTIONS: usize = 64;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AdmissionContext<'a> {
    pub repository: &'a str,
    pub release_version: &'a str,
    pub host_version: &'a str,
    pub sdk_major: u32,
    pub runtime_protocol: u32,
    pub supported_capabilities: &'a [&'a str],
    pub supported_permissions: &'a [&'a str],
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AdmissionReport {
    pub plugin_id: String,
    pub plugin_version: String,
    pub repository: String,
    pub runtime_entry: String,
    pub license_expression: String,
    pub capabilities: Vec<String>,
    pub permissions: Vec<String>,
    pub management_manifest: AdmittedPluginManifest,
    pub files: Vec<AdmittedFile>,
    pub expanded_bytes: u64,
    pub content_digest: String,
    /// Exact integrity-covered notice text retained for native recipe admission. It is never
    /// serialized into renderer or marketplace snapshots.
    #[serde(skip_serializing)]
    pub managed_recipe_notices: BTreeMap<String, String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AdmittedPluginManifest {
    pub schema_version: u32,
    pub sdk_major: u32,
    pub id: String,
    pub version: String,
    pub name_key: String,
    pub description_key: String,
    pub localization: PluginLocalization,
    pub settings: Vec<PluginSetting>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub dependencies: Vec<PluginDependency>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub model_providers: Vec<ModelProvider>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub language_servers: Vec<PackagedLanguageServer>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub language_server_catalog: Option<LanguageServerCatalog>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub language_server_recipes: Option<LanguageServerRecipes>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub task_authorization: Option<TaskAuthorization>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub workspace_tool: Option<WorkspaceTool>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub host_operations: Vec<HostOperationDeclaration>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub process_queries: Vec<ProcessQuery>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub tool_operations: Vec<ToolOperation>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AdmittedFile {
    pub path: String,
    pub size: u64,
    pub sha256: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum AdmissionError {
    PackageTooLarge,
    InvalidGzip(String),
    InvalidArchive(String),
    EntryLimit,
    InvalidPath(String),
    UnsupportedEntry(String),
    DuplicatePath(String),
    FileTooLarge(String),
    ExpandedSizeLimit,
    MissingManifest,
    ManifestTooLarge,
    InvalidManifest(String),
    Contract(String),
    Integrity(String),
    Storage(String),
}

impl fmt::Display for AdmissionError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::PackageTooLarge => write!(formatter, "plugin package exceeds the download limit"),
            Self::InvalidGzip(message) => write!(formatter, "invalid gzip stream: {message}"),
            Self::InvalidArchive(message) => write!(formatter, "invalid tar archive: {message}"),
            Self::EntryLimit => write!(
                formatter,
                "plugin package contains too many archive entries"
            ),
            Self::InvalidPath(path) => write!(formatter, "unsafe plugin package path: {path}"),
            Self::UnsupportedEntry(path) => write!(formatter, "unsupported archive entry: {path}"),
            Self::DuplicatePath(path) => write!(formatter, "duplicate plugin package path: {path}"),
            Self::FileTooLarge(path) => write!(
                formatter,
                "plugin package file exceeds the size limit: {path}"
            ),
            Self::ExpandedSizeLimit => {
                write!(formatter, "plugin package exceeds the expanded size limit")
            }
            Self::MissingManifest => write!(formatter, "plugin package is missing manifest.json"),
            Self::ManifestTooLarge => write!(formatter, "plugin package manifest is too large"),
            Self::InvalidManifest(message) => {
                write!(formatter, "invalid plugin package manifest: {message}")
            }
            Self::Contract(message) => {
                write!(formatter, "plugin package contract rejected: {message}")
            }
            Self::Integrity(message) => {
                write!(formatter, "plugin package integrity rejected: {message}")
            }
            Self::Storage(message) => write!(formatter, "plugin package storage failed: {message}"),
        }
    }
}

impl std::error::Error for AdmissionError {}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PackageManifest {
    schema_version: u32,
    sdk_major: u32,
    id: String,
    version: String,
    name_key: String,
    description_key: String,
    localization: PluginLocalization,
    settings: Vec<PluginSetting>,
    #[serde(default)]
    dependencies: Vec<PluginDependency>,
    #[serde(default)]
    model_providers: Vec<ModelProvider>,
    #[serde(default)]
    language_servers: Vec<PackagedLanguageServer>,
    #[serde(default)]
    language_server_catalog: Option<LanguageServerCatalog>,
    #[serde(default)]
    language_server_recipes: Option<LanguageServerRecipes>,
    #[serde(default)]
    task_authorization: Option<TaskAuthorization>,
    #[serde(default)]
    workspace_tool: Option<WorkspaceTool>,
    #[serde(default)]
    host_operations: Vec<HostOperationDeclaration>,
    #[serde(default)]
    process_queries: Vec<ProcessQuery>,
    #[serde(default)]
    tool_operations: Vec<ToolOperation>,
    capabilities: Vec<String>,
    #[serde(default)]
    permissions: Vec<String>,
    distribution: Distribution,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct HostOperationDeclaration {
    pub id: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PluginLocalization {
    pub default_locale: String,
    pub locales: BTreeMap<String, BTreeMap<String, String>>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PluginSetting {
    pub id: String,
    pub kind: String,
    pub label_key: String,
    #[serde(default)]
    pub description_key: Option<String>,
    pub default_value: PluginSettingValue,
    #[serde(default)]
    pub options: Option<Vec<PluginSettingOption>>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum PluginSettingValue {
    Text(String),
    Boolean(bool),
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PluginSettingOption {
    pub value: String,
    pub label_key: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TaskAuthorization {
    pub workspace_trust: WorkspaceTrust,
    #[serde(default)]
    pub task_confirmation: Option<TaskConfirmation>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WorkspaceTrust {
    pub id: String,
    pub label_key: String,
    #[serde(default)]
    pub description_key: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TaskConfirmation {
    pub remember_label_key: String,
    #[serde(default)]
    pub remember_description_key: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WorkspaceTool {
    pub id: String,
    pub title_key: String,
    pub icon: String,
    pub views: Vec<WorkspaceToolView>,
    pub default_view: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WorkspaceToolView {
    pub id: String,
    pub label_key: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Distribution {
    repository: String,
    runtime: Runtime,
    host_compatibility: HostCompatibility,
    license: License,
    integrity: BTreeMap<String, String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Runtime {
    protocol: u32,
    entry: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct HostCompatibility {
    minimum: String,
    maximum_exclusive: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct License {
    expression: String,
    file: String,
}

#[derive(Debug)]
struct ArchiveFile {
    bytes: Vec<u8>,
    size: u64,
    sha256: String,
}

pub fn inspect_package(
    package_bytes: &[u8],
    context: &AdmissionContext<'_>,
) -> Result<AdmissionReport, AdmissionError> {
    if package_bytes.len() > MAX_PACKAGE_BYTES {
        return Err(AdmissionError::PackageTooLarge);
    }
    validate_repository(context.repository)?;
    let files = read_archive(package_bytes)?;
    let manifest_file = files
        .get(MANIFEST_PATH)
        .ok_or(AdmissionError::MissingManifest)?;
    if manifest_file.bytes.len() > MAX_MANIFEST_BYTES {
        return Err(AdmissionError::ManifestTooLarge);
    }
    let manifest: PackageManifest = serde_json::from_slice(&manifest_file.bytes)
        .map_err(|error| AdmissionError::InvalidManifest(error.to_string()))?;
    validate_manifest(&manifest, context, &files)?;

    Ok(report_from(manifest, &files))
}

/// Revalidates an immutable extracted package immediately before activation.
///
/// This deliberately repeats the manifest, compatibility, declared authority, path, and SHA-256
/// checks performed at download admission. The installation directory is persistent local data,
/// so admission alone is not sufficient authority to execute it in a later process.
pub fn inspect_extracted_package(
    root: &Path,
    context: &AdmissionContext<'_>,
) -> Result<AdmissionReport, AdmissionError> {
    let root = root
        .canonicalize()
        .map_err(|error| storage_error("resolve extracted package", error))?;
    if !root.is_dir() {
        return Err(AdmissionError::Storage(
            "extracted package root is not a directory".to_owned(),
        ));
    }
    validate_repository(context.repository)?;
    let files = read_extracted_files(&root)?;
    let manifest_file = files
        .get(MANIFEST_PATH)
        .ok_or(AdmissionError::MissingManifest)?;
    if manifest_file.bytes.len() > MAX_MANIFEST_BYTES {
        return Err(AdmissionError::ManifestTooLarge);
    }
    let manifest: PackageManifest = serde_json::from_slice(&manifest_file.bytes)
        .map_err(|error| AdmissionError::InvalidManifest(error.to_string()))?;
    validate_manifest(&manifest, context, &files)?;
    Ok(report_from(manifest, &files))
}

fn report_from(
    manifest: PackageManifest,
    files: &BTreeMap<String, ArchiveFile>,
) -> AdmissionReport {
    let content_digest = canonical_content_digest(files);
    let admitted_files = files
        .iter()
        .map(|(path, file)| AdmittedFile {
            path: path.clone(),
            size: file.size,
            sha256: format!("sha256:{}", file.sha256),
        })
        .collect::<Vec<_>>();
    let expanded_bytes = admitted_files.iter().map(|file| file.size).sum();
    let managed_recipe_notices = manifest
        .language_server_recipes
        .as_ref()
        .into_iter()
        .flat_map(LanguageServerRecipes::notice_files)
        .filter_map(|(path, _)| {
            files.get(path).map(|file| {
                (
                    path.to_owned(),
                    String::from_utf8(file.bytes.clone())
                        .expect("managed recipe notice was validated as UTF-8"),
                )
            })
        })
        .collect();
    let management_manifest = AdmittedPluginManifest {
        schema_version: manifest.schema_version,
        sdk_major: manifest.sdk_major,
        id: manifest.id.clone(),
        version: manifest.version.clone(),
        name_key: manifest.name_key,
        description_key: manifest.description_key,
        localization: manifest.localization,
        settings: manifest.settings,
        dependencies: manifest.dependencies,
        model_providers: manifest.model_providers,
        language_servers: manifest.language_servers,
        language_server_catalog: manifest.language_server_catalog,
        language_server_recipes: manifest.language_server_recipes,
        task_authorization: manifest.task_authorization,
        workspace_tool: manifest.workspace_tool,
        host_operations: manifest.host_operations,
        process_queries: manifest.process_queries,
        tool_operations: manifest.tool_operations,
    };
    AdmissionReport {
        plugin_id: manifest.id,
        plugin_version: manifest.version,
        repository: manifest.distribution.repository,
        runtime_entry: manifest.distribution.runtime.entry,
        license_expression: manifest.distribution.license.expression,
        capabilities: manifest.capabilities,
        permissions: manifest.permissions,
        management_manifest,
        files: admitted_files,
        expanded_bytes,
        content_digest,
        managed_recipe_notices,
    }
}

fn canonical_content_digest(files: &BTreeMap<String, ArchiveFile>) -> String {
    let mut digest = Sha256::new();
    digest.update(b"asterlyn-plugin-content-v1\0");
    for (path, file) in files {
        digest.update((path.len() as u64).to_be_bytes());
        digest.update(path.as_bytes());
        digest.update(b"\0regular\0");
        digest.update(file.size.to_be_bytes());
        digest.update(file.sha256.as_bytes());
    }
    format!("sha256:{:x}", digest.finalize())
}

/// Expands a package only after the complete admission contract has succeeded.
///
/// The destination must not exist. Every file is created with `create_new`, so an admitted
/// archive can never replace host- or plugin-owned state. Callers should rename this directory
/// into a content-addressed final location only after this function returns successfully.
pub fn extract_admitted_package(
    package_bytes: &[u8],
    context: &AdmissionContext<'_>,
    destination: &Path,
) -> Result<AdmissionReport, AdmissionError> {
    let report = inspect_package(package_bytes, context)?;
    let files = read_archive(package_bytes)?;
    fs::create_dir(destination).map_err(|error| storage_error("create extraction root", error))?;
    let result = (|| {
        for admitted in &report.files {
            let file = files.get(&admitted.path).ok_or_else(|| {
                AdmissionError::Integrity(format!("admitted file disappeared: {}", admitted.path))
            })?;
            let path = destination.join(&admitted.path);
            if let Some(parent) = path.parent() {
                fs::create_dir_all(parent)
                    .map_err(|error| storage_error("create package directory", error))?;
            }
            let mut output = OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(&path)
                .map_err(|error| storage_error("create package file", error))?;
            output
                .write_all(&file.bytes)
                .map_err(|error| storage_error("write package file", error))?;
            output
                .sync_all()
                .map_err(|error| storage_error("sync package file", error))?;
        }
        Ok(report)
    })();
    if result.is_err() {
        let _ = fs::remove_dir_all(destination);
    }
    result
}

fn storage_error(operation: &str, error: std::io::Error) -> AdmissionError {
    AdmissionError::Storage(format!("{operation}: {error}"))
}

fn read_archive(package_bytes: &[u8]) -> Result<BTreeMap<String, ArchiveFile>, AdmissionError> {
    let decoder = GzDecoder::new(Cursor::new(package_bytes));
    let mut archive = tar::Archive::new(decoder);
    let entries = archive
        .entries()
        .map_err(|error| classify_archive_error(error.to_string()))?;
    let mut files = BTreeMap::new();
    let mut identities = BTreeSet::new();
    let mut expanded_bytes = 0_u64;
    let mut entry_count = 0_usize;

    for entry in entries {
        entry_count += 1;
        if entry_count > MAX_ARCHIVE_ENTRIES {
            return Err(AdmissionError::EntryLimit);
        }
        let mut entry = entry.map_err(|error| AdmissionError::InvalidArchive(error.to_string()))?;
        let path_bytes = entry.path_bytes();
        let path = std::str::from_utf8(path_bytes.as_ref())
            .map_err(|_| AdmissionError::InvalidPath("non-UTF-8 path".into()))?;
        let path = validate_archive_path(path)?;
        let entry_type = entry.header().entry_type();
        if entry_type.is_dir() {
            continue;
        }
        if !entry_type.is_file() {
            return Err(AdmissionError::UnsupportedEntry(path));
        }
        if entry.size() > MAX_FILE_BYTES {
            return Err(AdmissionError::FileTooLarge(path));
        }
        expanded_bytes = expanded_bytes
            .checked_add(entry.size())
            .ok_or(AdmissionError::ExpandedSizeLimit)?;
        if expanded_bytes > MAX_EXPANDED_BYTES {
            return Err(AdmissionError::ExpandedSizeLimit);
        }
        let identity = path.to_lowercase();
        if !identities.insert(identity) || files.contains_key(&path) {
            return Err(AdmissionError::DuplicatePath(path));
        }
        let capacity = usize::try_from(entry.size())
            .map_err(|_| AdmissionError::FileTooLarge(path.clone()))?;
        let mut bytes = Vec::with_capacity(capacity);
        entry
            .read_to_end(&mut bytes)
            .map_err(|error| AdmissionError::InvalidArchive(error.to_string()))?;
        if bytes.len() as u64 != entry.size() {
            return Err(AdmissionError::InvalidArchive(format!(
                "archive size mismatch for {path}"
            )));
        }
        let sha256 = format!("{:x}", Sha256::digest(&bytes));
        files.insert(
            path,
            ArchiveFile {
                bytes,
                size: entry.size(),
                sha256,
            },
        );
    }
    Ok(files)
}

fn read_extracted_files(root: &Path) -> Result<BTreeMap<String, ArchiveFile>, AdmissionError> {
    let mut files = BTreeMap::new();
    let mut identities = BTreeSet::new();
    let mut pending = vec![root.to_path_buf()];
    let mut entry_count = 0_usize;
    let mut expanded_bytes = 0_u64;
    while let Some(directory) = pending.pop() {
        let entries = fs::read_dir(&directory)
            .map_err(|error| storage_error("read extracted package directory", error))?;
        for entry in entries {
            let entry =
                entry.map_err(|error| storage_error("read extracted package entry", error))?;
            entry_count += 1;
            if entry_count > MAX_ARCHIVE_ENTRIES {
                return Err(AdmissionError::EntryLimit);
            }
            let file_type = entry
                .file_type()
                .map_err(|error| storage_error("inspect extracted package entry", error))?;
            let path = entry.path();
            if file_type.is_symlink() {
                return Err(AdmissionError::UnsupportedEntry(
                    path.to_string_lossy().into_owned(),
                ));
            }
            if file_type.is_dir() {
                pending.push(path);
                continue;
            }
            let relative = path
                .strip_prefix(root)
                .map_err(|_| AdmissionError::InvalidPath(path.to_string_lossy().into_owned()))?;
            let relative = relative.to_str().ok_or_else(|| {
                AdmissionError::InvalidPath("non-UTF-8 extracted path".to_owned())
            })?;
            // Only paths reconstructed by the Windows filesystem have native
            // separators. Archive entries and manifest keys must already use '/'.
            #[cfg(windows)]
            let relative = &relative.replace('\\', "/");
            let relative = validate_archive_path(relative)?;
            if !file_type.is_file() {
                return Err(AdmissionError::UnsupportedEntry(relative));
            }
            let metadata = entry
                .metadata()
                .map_err(|error| storage_error("inspect extracted package file", error))?;
            if metadata.len() > MAX_FILE_BYTES {
                return Err(AdmissionError::FileTooLarge(relative));
            }
            expanded_bytes = expanded_bytes
                .checked_add(metadata.len())
                .ok_or(AdmissionError::ExpandedSizeLimit)?;
            if expanded_bytes > MAX_EXPANDED_BYTES {
                return Err(AdmissionError::ExpandedSizeLimit);
            }
            let identity = relative.to_lowercase();
            if !identities.insert(identity) || files.contains_key(&relative) {
                return Err(AdmissionError::DuplicatePath(relative));
            }
            let bytes = fs::read(&path)
                .map_err(|error| storage_error("read extracted package file", error))?;
            if bytes.len() as u64 != metadata.len() {
                return Err(AdmissionError::Storage(format!(
                    "extracted package file changed while reading: {relative}"
                )));
            }
            let sha256 = format!("{:x}", Sha256::digest(&bytes));
            files.insert(
                relative,
                ArchiveFile {
                    bytes,
                    size: metadata.len(),
                    sha256,
                },
            );
        }
    }
    Ok(files)
}

fn classify_archive_error(message: String) -> AdmissionError {
    if message.to_ascii_lowercase().contains("gzip") {
        AdmissionError::InvalidGzip(message)
    } else {
        AdmissionError::InvalidArchive(message)
    }
}

fn validate_archive_path(path: &str) -> Result<String, AdmissionError> {
    if path.is_empty()
        || path.len() > 512
        || path.contains('\0')
        || path.contains('\\')
        || path.starts_with('/')
        || path.starts_with("//")
        || path.as_bytes().get(1) == Some(&b':')
    {
        return Err(AdmissionError::InvalidPath(path.into()));
    }
    let candidate = Path::new(path);
    if candidate.components().any(|component| {
        matches!(
            component,
            Component::ParentDir | Component::RootDir | Component::Prefix(_)
        )
    }) || candidate
        .components()
        .any(|component| matches!(component, Component::CurDir))
    {
        return Err(AdmissionError::InvalidPath(path.into()));
    }
    let normalized = candidate.to_string_lossy().to_string();
    if normalized.is_empty() {
        return Err(AdmissionError::InvalidPath(path.into()));
    }
    Ok(normalized)
}

fn validate_manifest(
    manifest: &PackageManifest,
    context: &AdmissionContext<'_>,
    files: &BTreeMap<String, ArchiveFile>,
) -> Result<(), AdmissionError> {
    if !matches!(
        manifest.schema_version,
        LEGACY_PACKAGE_SCHEMA_VERSION | PACKAGE_SCHEMA_VERSION
    ) {
        return Err(contract(
            "runtime installation requires package schema 2 or 3",
        ));
    }
    if manifest.sdk_major != context.sdk_major {
        return Err(contract("plugin SDK major is not supported"));
    }
    validate_identifier(&manifest.id, "plugin ID")?;
    validate_version(&manifest.version, "plugin version")?;
    validate_version(context.release_version, "Release version")?;
    if manifest.version != context.release_version {
        return Err(contract(
            "manifest version does not match the Release version",
        ));
    }
    asterlyn_plugin_dependencies::validate_declarations(&manifest.id, &manifest.dependencies)
        .map_err(|e| contract(e.to_string()))?;
    if !manifest.dependencies.is_empty()
        && !manifest
            .capabilities
            .iter()
            .any(|c| c == "pluginDependencies")
    {
        return Err(contract(
            "required plugins need the pluginDependencies capability",
        ));
    }
    validate_management_manifest(manifest)?;
    validate_repository(&manifest.distribution.repository)?;
    if manifest.distribution.repository != context.repository {
        return Err(contract(
            "manifest repository does not match the configured source",
        ));
    }
    if manifest.distribution.runtime.protocol != context.runtime_protocol {
        return Err(contract("plugin-host runtime protocol is not supported"));
    }
    let runtime_entry = validate_archive_path(&manifest.distribution.runtime.entry)?;
    if runtime_entry == MANIFEST_PATH || !runtime_entry.ends_with(".js") {
        return Err(contract(
            "runtime entry must be a packaged JavaScript artifact",
        ));
    }
    if !files.contains_key(&runtime_entry) {
        return Err(contract("runtime entry is missing from the package"));
    }
    validate_host_compatibility(
        &manifest.distribution.host_compatibility,
        context.host_version,
    )?;
    validate_license(&manifest.distribution.license, files)?;
    validate_declared_values(
        &manifest.capabilities,
        context.supported_capabilities,
        "capability",
    )?;
    validate_declared_values(
        &manifest.permissions,
        context.supported_permissions,
        "permission",
    )?;
    require_declared_authority(
        !manifest.process_queries.is_empty(),
        &manifest.capabilities,
        "processQueries",
        &manifest.permissions,
        "host.process.query",
    )?;
    language_authority::validate(&manifest.capabilities, &manifest.permissions)?;
    language_catalog::validate_authority(
        manifest.language_server_catalog.as_ref(),
        &manifest.capabilities,
    )?;
    language_recipes::validate_authority(
        manifest.language_server_recipes.as_ref(),
        manifest.language_server_catalog.as_ref(),
        &manifest.capabilities,
        &manifest.permissions,
    )?;
    validate_recipe_notice_files(manifest.language_server_recipes.as_ref(), files)?;
    if let Some(catalog) = &manifest.language_server_catalog {
        let messages = &manifest.localization.locales[&manifest.localization.default_locale];
        if catalog.label_keys().any(|key| !messages.contains_key(key)) {
            return Err(contract(
                "language server catalog references a missing default message",
            ));
        }
    }
    analysis_programs::validate(
        &manifest.capabilities,
        &manifest.permissions,
        &manifest.dependencies,
        &manifest.model_providers,
        &manifest.language_servers,
        |entry| files.contains_key(entry),
    )?;
    require_host_operation_authority(manifest)?;
    require_declared_authority(
        !manifest.tool_operations.is_empty(),
        &manifest.capabilities,
        "toolOperations",
        &manifest.permissions,
        "host.tool.execute",
    )?;
    validate_integrity(&manifest.distribution.integrity, files)?;
    Ok(())
}

fn validate_recipe_notice_files(
    recipes: Option<&LanguageServerRecipes>,
    files: &BTreeMap<String, ArchiveFile>,
) -> Result<(), AdmissionError> {
    let Some(recipes) = recipes else {
        return Ok(());
    };
    let mut total_bytes = 0_usize;
    for (path, expected_digest) in recipes.notice_files() {
        let file = files
            .get(path)
            .filter(|_| path != MANIFEST_PATH)
            .ok_or_else(|| contract("managed language server recipe notice is missing"))?;
        let text = std::str::from_utf8(&file.bytes)
            .map_err(|_| contract("managed language server recipe notice is not UTF-8"))?;
        if file.bytes.is_empty()
            || file.bytes.len() > language_recipes::MAX_NOTICE_BYTES
            || text
                .chars()
                .any(|character| character.is_control() && !matches!(character, '\n' | '\r' | '\t'))
            || format!("sha256:{}", file.sha256) != expected_digest
        {
            return Err(contract("invalid managed language server recipe notice"));
        }
        total_bytes = total_bytes
            .checked_add(file.bytes.len())
            .filter(|bytes| *bytes <= language_recipes::MAX_TOTAL_NOTICE_BYTES)
            .ok_or_else(|| contract("managed language server recipe notices exceed their limit"))?;
    }
    Ok(())
}

fn require_declared_authority(
    present: bool,
    capabilities: &[String],
    capability: &str,
    permissions: &[String],
    permission: &str,
) -> Result<(), AdmissionError> {
    if present
        && (!capabilities.iter().any(|value| value == capability)
            || !permissions.iter().any(|value| value == permission))
    {
        return Err(contract(format!(
            "{capability} declarations require {permission}"
        )));
    }
    Ok(())
}

fn validate_management_manifest(manifest: &PackageManifest) -> Result<(), AdmissionError> {
    validate_message_key(&manifest.name_key, "plugin name key")?;
    validate_message_key(&manifest.description_key, "plugin description key")?;
    let localization = &manifest.localization;
    if localization.locales.is_empty() || localization.locales.len() > 16 {
        return Err(contract("invalid plugin locale count"));
    }
    validate_locale(&localization.default_locale)?;
    let default_messages = localization
        .locales
        .get(&localization.default_locale)
        .ok_or_else(|| contract("plugin default locale is missing"))?;
    let mut total_characters = 0_usize;
    for (locale, messages) in &localization.locales {
        validate_locale(locale)?;
        if messages.len() > 512 {
            return Err(contract("too many plugin localization messages"));
        }
        total_characters = total_characters.saturating_add(locale.chars().count());
        for (key, value) in messages {
            validate_message_key(key, "plugin localization key")?;
            if value.is_empty()
                || value.chars().count() > MAX_LOCALIZATION_VALUE_CHARACTERS
                || value.chars().any(|character| {
                    character.is_control() && !matches!(character, '\n' | '\r' | '\t')
                })
            {
                return Err(contract("invalid plugin localization value"));
            }
            total_characters = total_characters
                .saturating_add(key.chars().count())
                .saturating_add(value.chars().count());
            if total_characters > MAX_LOCALIZATION_CHARACTERS {
                return Err(contract("plugin localization exceeds its size limit"));
            }
        }
    }

    let mut referenced = vec![
        manifest.name_key.as_str(),
        manifest.description_key.as_str(),
    ];
    let mut setting_ids = BTreeSet::new();
    if manifest.settings.len() > MAX_SETTINGS {
        return Err(contract("too many plugin settings"));
    }
    for setting in &manifest.settings {
        validate_identifier(&setting.id, "plugin setting ID")?;
        if !setting_ids.insert(setting.id.as_str()) {
            return Err(contract("duplicate plugin setting ID"));
        }
        validate_message_key(&setting.label_key, "plugin setting label key")?;
        referenced.push(&setting.label_key);
        if let Some(key) = setting.description_key.as_deref() {
            validate_message_key(key, "plugin setting description key")?;
            referenced.push(key);
        }
        match (
            setting.kind.as_str(),
            &setting.default_value,
            setting.options.as_deref(),
        ) {
            ("boolean", PluginSettingValue::Boolean(_), None | Some([])) => {}
            ("enum", PluginSettingValue::Text(default), Some(options))
                if !options.is_empty() && options.len() <= MAX_SETTING_OPTIONS =>
            {
                let mut values = BTreeSet::new();
                for option in options {
                    if option.value.is_empty()
                        || option.value.chars().count() > 256
                        || !values.insert(option.value.as_str())
                    {
                        return Err(contract("invalid plugin setting option"));
                    }
                    validate_message_key(&option.label_key, "plugin setting option label key")?;
                    referenced.push(&option.label_key);
                }
                if !values.contains(default.as_str()) {
                    return Err(contract("plugin setting default is not an option"));
                }
            }
            _ => return Err(contract("invalid plugin setting declaration")),
        }
    }

    if let Some(authorization) = &manifest.task_authorization {
        let workspace = &authorization.workspace_trust;
        validate_identifier(&workspace.id, "workspace trust ID")?;
        if setting_ids.contains(workspace.id.as_str()) {
            return Err(contract(
                "workspace trust ID conflicts with a plugin setting",
            ));
        }
        validate_message_key(&workspace.label_key, "workspace trust label key")?;
        referenced.push(&workspace.label_key);
        if let Some(key) = workspace.description_key.as_deref() {
            validate_message_key(key, "workspace trust description key")?;
            referenced.push(key);
        }
        if let Some(confirmation) = &authorization.task_confirmation {
            validate_message_key(
                &confirmation.remember_label_key,
                "task confirmation label key",
            )?;
            referenced.push(&confirmation.remember_label_key);
            if let Some(key) = confirmation.remember_description_key.as_deref() {
                validate_message_key(key, "task confirmation description key")?;
                referenced.push(key);
            }
        }
    }

    if let Some(tool) = &manifest.workspace_tool {
        validate_identifier(&tool.id, "workspace tool ID")?;
        validate_message_key(&tool.title_key, "workspace tool title key")?;
        referenced.push(&tool.title_key);
        if !matches!(tool.icon.as_str(), "device" | "list" | "puzzle")
            || tool.views.is_empty()
            || tool.views.len() > 16
        {
            return Err(contract("invalid plugin workspace tool"));
        }
        let mut view_ids = BTreeSet::new();
        for view in &tool.views {
            validate_identifier(&view.id, "workspace tool view ID")?;
            if !view_ids.insert(view.id.as_str()) {
                return Err(contract("duplicate workspace tool view ID"));
            }
            validate_message_key(&view.label_key, "workspace tool view label key")?;
            referenced.push(&view.label_key);
        }
        if !view_ids.contains(tool.default_view.as_str()) {
            return Err(contract("workspace tool default view is missing"));
        }
    }

    match manifest.schema_version {
        LEGACY_PACKAGE_SCHEMA_VERSION => {
            if !manifest.host_operations.is_empty() {
                return Err(contract("package schema 2 cannot declare hostOperations"));
            }
            validate_process_queries(&manifest.process_queries)?;
            validate_tool_operations(&manifest.tool_operations)?;
        }
        PACKAGE_SCHEMA_VERSION => {
            if !manifest.process_queries.is_empty() || !manifest.tool_operations.is_empty() {
                return Err(contract(
                    "package schema 3 forbids package-authored processQueries and toolOperations",
                ));
            }
            validate_host_operations(&manifest.host_operations)?;
        }
        _ => unreachable!("schema version was validated before management metadata"),
    }

    if referenced
        .into_iter()
        .any(|key| !default_messages.contains_key(key))
    {
        return Err(contract(
            "plugin default locale is missing a referenced message",
        ));
    }
    Ok(())
}

fn validate_host_operations(operations: &[HostOperationDeclaration]) -> Result<(), AdmissionError> {
    if operations.len() > 64 {
        return Err(contract("too many host operations"));
    }
    let mut ids = BTreeSet::new();
    for operation in operations {
        validate_identifier(&operation.id, "host operation ID")?;
        if !ids.insert(operation.id.as_str()) {
            return Err(contract("duplicate host operation ID"));
        }
    }
    Ok(())
}

fn require_host_operation_authority(manifest: &PackageManifest) -> Result<(), AdmissionError> {
    for operation in &manifest.host_operations {
        let (capability, permission) = match operation.id.as_str() {
            "adb.devices" => ("processQueries", "host.process.query"),
            "android.apk.inspect"
            | "android.adb.install"
            | "android.adb.uninstall"
            | "android.adb.launch" => ("toolOperations", "host.tool.execute"),
            _ => {
                return Err(contract(format!(
                    "unsupported host operation: {}",
                    operation.id
                )));
            }
        };
        require_declared_authority(
            true,
            &manifest.capabilities,
            capability,
            &manifest.permissions,
            permission,
        )?;
    }
    Ok(())
}

fn validate_locale(value: &str) -> Result<(), AdmissionError> {
    if value.is_empty()
        || value.len() > 35
        || value.starts_with('-')
        || value.ends_with('-')
        || !value
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-')
    {
        return Err(contract("invalid plugin locale"));
    }
    Ok(())
}

fn validate_message_key(value: &str, kind: &str) -> Result<(), AdmissionError> {
    validate_identifier(value, kind)
}

fn validate_host_compatibility(
    compatibility: &HostCompatibility,
    host_version: &str,
) -> Result<(), AdmissionError> {
    let host = parse_version(host_version, "host version")?;
    let minimum = parse_version(&compatibility.minimum, "minimum host version")?;
    if compare_versions(&host, &minimum).is_lt() {
        return Err(contract("host is older than the package minimum"));
    }
    if let Some(maximum) = compatibility.maximum_exclusive.as_deref() {
        let maximum = parse_version(maximum, "maximum host version")?;
        if compare_versions(&host, &maximum).is_ge() {
            return Err(contract("host is outside the package compatibility range"));
        }
    }
    Ok(())
}

fn validate_license(
    license: &License,
    files: &BTreeMap<String, ArchiveFile>,
) -> Result<(), AdmissionError> {
    if license.expression.len() > 256 || spdx::Expression::parse(&license.expression).is_err() {
        return Err(contract("license expression is not valid SPDX"));
    }
    let license_path = validate_archive_path(&license.file)?;
    if license_path == MANIFEST_PATH || !files.contains_key(&license_path) {
        return Err(contract("declared license text is missing"));
    }
    Ok(())
}

fn validate_integrity(
    integrity: &BTreeMap<String, String>,
    files: &BTreeMap<String, ArchiveFile>,
) -> Result<(), AdmissionError> {
    if integrity.len() + 1 != files.len() {
        return Err(AdmissionError::Integrity(
            "integrity table must cover every file except manifest.json".into(),
        ));
    }
    for (path, file) in files {
        if path == MANIFEST_PATH {
            continue;
        }
        let expected = integrity.get(path).ok_or_else(|| {
            AdmissionError::Integrity(format!("integrity entry is missing for {path}"))
        })?;
        if expected != &format!("sha256:{}", file.sha256) {
            return Err(AdmissionError::Integrity(format!(
                "SHA-256 mismatch for {path}"
            )));
        }
    }
    for path in integrity.keys() {
        let normalized = validate_archive_path(path)?;
        if normalized != *path || path == MANIFEST_PATH || !files.contains_key(path) {
            return Err(AdmissionError::Integrity(format!(
                "integrity table references an invalid file: {path}"
            )));
        }
    }
    Ok(())
}

fn validate_declared_values(
    values: &[String],
    supported: &[&str],
    kind: &str,
) -> Result<(), AdmissionError> {
    if values.len() > 64 {
        return Err(contract(format!("too many declared {kind}s")));
    }
    let mut seen = BTreeSet::new();
    for value in values {
        validate_identifier(value, kind)?;
        if !seen.insert(value) {
            return Err(contract(format!("duplicate {kind}: {value}")));
        }
        if !supported.contains(&value.as_str()) {
            return Err(contract(format!("unsupported required {kind}: {value}")));
        }
    }
    Ok(())
}

fn validate_identifier(value: &str, kind: &str) -> Result<(), AdmissionError> {
    if value.is_empty()
        || value.len() > 128
        || !value
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'.' | b'-' | b'_'))
    {
        return Err(contract(format!("invalid {kind}")));
    }
    Ok(())
}

fn validate_repository(repository: &str) -> Result<(), AdmissionError> {
    let Some((owner, name)) = repository.split_once('/') else {
        return Err(contract("repository must use owner/name form"));
    };
    if name.contains('/') || repository.len() > 200 {
        return Err(contract("repository must use owner/name form"));
    }
    validate_github_segment(owner, "repository owner")?;
    validate_github_segment(name, "repository name")?;
    if repository != repository.to_ascii_lowercase() {
        return Err(contract(
            "repository identity must be normalized to lowercase",
        ));
    }
    Ok(())
}

fn validate_github_segment(value: &str, kind: &str) -> Result<(), AdmissionError> {
    if value.is_empty()
        || value.len() > 100
        || value.starts_with('.')
        || value.ends_with('.')
        || !value
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'.' | b'-' | b'_'))
    {
        return Err(contract(format!("invalid {kind}")));
    }
    Ok(())
}

fn validate_version(value: &str, kind: &str) -> Result<(), AdmissionError> {
    parse_version(value, kind).map(|_| ())
}

fn parse_version(value: &str, kind: &str) -> Result<Vec<u64>, AdmissionError> {
    let raw = value.strip_prefix('v').unwrap_or(value);
    let core = raw.split_once('-').map_or(raw, |(core, _)| core);
    let parts = core
        .split('.')
        .map(str::parse::<u64>)
        .collect::<Result<Vec<_>, _>>()
        .map_err(|_| contract(format!("invalid {kind}")))?;
    if parts.len() != 3 || raw.is_empty() || raw.len() > 64 {
        return Err(contract(format!("invalid {kind}")));
    }
    Ok(parts)
}

fn compare_versions(left: &[u64], right: &[u64]) -> std::cmp::Ordering {
    left.cmp(right)
}

fn contract(message: impl Into<String>) -> AdmissionError {
    AdmissionError::Contract(message.into())
}

#[cfg(test)]
mod tests;
