//! Static managed-language installation recipes.
//!
//! This package contract transports bounded, integrity-covered inputs. The desktop host still
//! converts every declaration into the native language-service recipe and re-admits its canonical
//! digest before it can become an installation option.

use std::collections::BTreeSet;

use serde::{Deserialize, Serialize};
use url::{Host, Url};

use super::{AdmissionError, contract};
use crate::language_catalog::{CatalogPlatform, LanguageServerCatalog};

pub const CAPABILITY: &str = "managedLanguageServers";
pub const PERMISSION: &str = "host.managed-language-servers.manage";
pub const SCHEMA_VERSION: u32 = 1;
pub const MAX_RECIPES: usize = 64;
pub const MAX_NOTICE_BYTES: usize = 128 * 1024;
pub const MAX_TOTAL_NOTICE_BYTES: usize = 1024 * 1024;
const MAX_DOWNLOAD_BYTES: u64 = 512 * 1024 * 1024;
const MAX_EXPANDED_BYTES: u64 = 2 * 1024 * 1024 * 1024;
const MAX_URL_BYTES: usize = 4_096;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "bindings", derive(schemars::JsonSchema))]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct LanguageServerRecipes {
    #[cfg_attr(feature = "bindings", schemars(range(min = 1, max = 1)))]
    pub schema_version: u32,
    #[cfg_attr(feature = "bindings", schemars(length(min = 1, max = 64)))]
    pub recipes: Vec<LanguageServerRecipe>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "bindings", derive(schemars::JsonSchema))]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct LanguageServerRecipe {
    pub server_id: String,
    pub version: String,
    pub target: LanguageServerRecipeTarget,
    pub recipe_digest: String,
    pub archive_digest: String,
    pub content_digest: String,
    pub source: String,
    #[cfg_attr(feature = "bindings", schemars(length(max = 8)))]
    pub allowed_redirect_origins: Vec<String>,
    pub format: LanguageServerRecipeArchiveFormat,
    pub download_bytes: u64,
    pub expanded_bytes: u64,
    pub license: LanguageServerRecipeLicense,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[cfg_attr(feature = "bindings", derive(schemars::JsonSchema))]
pub enum LanguageServerRecipeTarget {
    #[serde(rename = "aarch64-apple-darwin")]
    MacosArm64,
    #[serde(rename = "x86_64-apple-darwin")]
    MacosX64,
    #[serde(rename = "aarch64-unknown-linux-gnu")]
    LinuxArm64,
    #[serde(rename = "x86_64-unknown-linux-gnu")]
    LinuxX64,
    #[serde(rename = "aarch64-pc-windows-msvc")]
    WindowsArm64,
    #[serde(rename = "x86_64-pc-windows-msvc")]
    WindowsX64,
}

impl LanguageServerRecipeTarget {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::MacosArm64 => "aarch64-apple-darwin",
            Self::MacosX64 => "x86_64-apple-darwin",
            Self::LinuxArm64 => "aarch64-unknown-linux-gnu",
            Self::LinuxX64 => "x86_64-unknown-linux-gnu",
            Self::WindowsArm64 => "aarch64-pc-windows-msvc",
            Self::WindowsX64 => "x86_64-pc-windows-msvc",
        }
    }

    fn platform(self) -> CatalogPlatform {
        match self {
            Self::MacosArm64 => CatalogPlatform::MacosArm64,
            Self::MacosX64 => CatalogPlatform::MacosX64,
            Self::LinuxArm64 => CatalogPlatform::LinuxArm64,
            Self::LinuxX64 => CatalogPlatform::LinuxX64,
            Self::WindowsArm64 => CatalogPlatform::WindowsArm64,
            Self::WindowsX64 => CatalogPlatform::WindowsX64,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "bindings", derive(schemars::JsonSchema))]
#[serde(tag = "kind", rename_all = "kebab-case", deny_unknown_fields)]
pub enum LanguageServerRecipeArchiveFormat {
    TarGzip,
    Zip,
    Gzip {
        #[serde(rename = "outputPath")]
        output_path: String,
        executable: bool,
    },
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "bindings", derive(schemars::JsonSchema))]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct LanguageServerRecipeLicense {
    pub expression: String,
    pub notice_url: String,
    pub notice_digest: String,
    pub notice_file: String,
}

impl LanguageServerRecipes {
    pub(super) fn validate(&self, catalog: &LanguageServerCatalog) -> Result<(), AdmissionError> {
        let invalid = || contract("invalid managed language server recipes");
        if self.schema_version != SCHEMA_VERSION
            || self.recipes.is_empty()
            || self.recipes.len() > MAX_RECIPES
        {
            return Err(invalid());
        }
        let mut slots = BTreeSet::new();
        for recipe in &self.recipes {
            let server = catalog
                .servers
                .iter()
                .find(|server| server.id == recipe.server_id)
                .ok_or_else(invalid)?;
            if !server.platforms.contains(&recipe.target.platform())
                || !slots.insert((recipe.server_id.as_str(), recipe.target))
                || !version(&recipe.version)
                || !digest(&recipe.recipe_digest)
                || !digest(&recipe.archive_digest)
                || !digest(&recipe.content_digest)
                || !digest(&recipe.license.notice_digest)
                || recipe.allowed_redirect_origins.len() > 8
                || !unique(&recipe.allowed_redirect_origins)
                || recipe.download_bytes == 0
                || recipe.download_bytes > MAX_DOWNLOAD_BYTES
                || recipe.expanded_bytes == 0
                || recipe.expanded_bytes > MAX_EXPANDED_BYTES
                || recipe.license.expression.is_empty()
                || recipe.license.expression.len() > 256
                || recipe.license.expression.trim() != recipe.license.expression
                || spdx::Expression::parse(&recipe.license.expression).is_err()
                || !https_url(&recipe.source, false)
                || !https_url(&recipe.license.notice_url, false)
                || recipe
                    .allowed_redirect_origins
                    .iter()
                    .any(|value| !https_url(value, true))
                || !package_path(&recipe.license.notice_file)
                || !archive_format(&recipe.format)
            {
                return Err(invalid());
            }
        }
        Ok(())
    }

    pub(super) fn notice_files(&self) -> impl Iterator<Item = (&str, &str)> {
        self.recipes.iter().map(|recipe| {
            (
                recipe.license.notice_file.as_str(),
                recipe.license.notice_digest.as_str(),
            )
        })
    }
}

pub(super) fn validate_authority(
    recipes: Option<&LanguageServerRecipes>,
    catalog: Option<&LanguageServerCatalog>,
    capabilities: &[String],
    permissions: &[String],
) -> Result<(), AdmissionError> {
    let capability = capabilities.iter().any(|value| value == CAPABILITY);
    let permission = permissions.iter().any(|value| value == PERMISSION);
    if recipes.is_some() != capability || recipes.is_some() != permission {
        return Err(contract(
            "languageServerRecipes requires managedLanguageServers and host.managed-language-servers.manage",
        ));
    }
    if let Some(recipes) = recipes {
        let catalog = catalog.ok_or_else(|| {
            contract("languageServerRecipes requires a static languageServerCatalog")
        })?;
        recipes.validate(catalog)?;
    }
    Ok(())
}

fn digest(value: &str) -> bool {
    value.strip_prefix("sha256:").is_some_and(|hex| {
        hex.len() == 64
            && hex
                .bytes()
                .all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte))
    })
}

fn version(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 128
        && value.as_bytes()[0].is_ascii_alphanumeric()
        && value
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'.' | b'-' | b'_' | b'+'))
}

fn unique(values: &[String]) -> bool {
    values.iter().collect::<BTreeSet<_>>().len() == values.len()
}

fn https_url(value: &str, origin_only: bool) -> bool {
    if value.len() > MAX_URL_BYTES {
        return false;
    }
    let Ok(url) = Url::parse(value) else {
        return false;
    };
    let public_domain = matches!(
        url.host(),
        Some(Host::Domain(domain))
            if domain != "localhost"
                && !domain.ends_with(".localhost")
                && !domain.ends_with(".local")
    );
    url.scheme() == "https"
        && public_domain
        && url.username().is_empty()
        && url.password().is_none()
        && url.fragment().is_none()
        && (!origin_only || url.path() == "/" && url.query().is_none())
}

fn package_path(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 512
        && !value.contains(['\0', '\\'])
        && !value.starts_with('/')
        && value.as_bytes().get(1) != Some(&b':')
        && value
            .split('/')
            .all(|component| !component.is_empty() && component != "." && component != "..")
}

fn archive_format(format: &LanguageServerRecipeArchiveFormat) -> bool {
    match format {
        LanguageServerRecipeArchiveFormat::TarGzip | LanguageServerRecipeArchiveFormat::Zip => true,
        LanguageServerRecipeArchiveFormat::Gzip { output_path, .. } => package_path(output_path),
    }
}
