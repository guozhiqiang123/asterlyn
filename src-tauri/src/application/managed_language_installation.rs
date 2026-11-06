use asterlyn_language_service::management::{
    ManagedArtifact, ManagedConfirmedInstall, ManagedInstallError, ManagedInstallationExecutor,
    ManagedInstallationSnapshot, ManagedInstallationTaskRegistry, ManagedOperationKind,
    ManagedRecipeReference, ManagedRecipeRegistry, ManagedRecipeSummary, ManagedServerId,
    ManagementAuthority,
};
use serde::{Serialize, Serializer};
use std::sync::{Arc, RwLock};
use std::time::{Instant, SystemTime, UNIX_EPOCH};
use tauri::Manager;

const STORE_DIRECTORY: &str = "managed-language-tools-v1";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ManagedLanguageEnvironment {
    protocol_version: u32,
    platform: &'static str,
    target: &'static str,
    installation: ManagedInstallationSnapshot,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ManagedLanguageRecipeCatalog {
    protocol_version: u32,
    target: &'static str,
    recipes: Vec<ManagedLanguageRecipeSummary>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ManagedLanguageRecipeSummary {
    reference: ManagedLanguageRecipeReference,
    version: String,
    archive_digest: String,
    content_digest: String,
    download_bytes: u64,
    expanded_bytes: u64,
    source: String,
    license: ManagedLanguageRecipeLicense,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ManagedLanguageRecipeReference {
    server: ManagedServerId,
    target: String,
    recipe_digest: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ManagedLanguageRecipeLicense {
    expression: String,
    notice_url: String,
    notice_digest: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ManagedLanguageInstallReview {
    protocol_version: u32,
    review_id: String,
    kind: ManagedOperationKind,
    artifact: ManagedArtifact,
    index_revision: u64,
    download_bytes: u64,
    expanded_bytes: u64,
    recipe: ManagedLanguageRecipeSummary,
    #[serde(serialize_with = "serialize_notice_text")]
    notice_text: Arc<str>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ManagedLanguageInstallStarted {
    protocol_version: u32,
    operation_id: String,
}

impl ManagedLanguageInstallStarted {
    pub(crate) fn operation_id(&self) -> &str {
        &self.operation_id
    }
}

#[derive(Debug, Clone, Copy, Serialize)]
#[serde(rename_all = "kebab-case")]
pub(crate) enum ManagedLanguageInstallOutcome {
    Completed,
    Cancelled,
    Failed,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ManagedLanguageInstallCompletion {
    protocol_version: u32,
    operation_id: String,
    outcome: ManagedLanguageInstallOutcome,
    failure: Option<ManagedInstallError>,
    installation: Option<ManagedInstallationSnapshot>,
}

impl ManagedLanguageInstallCompletion {
    pub(crate) fn worker_failed(operation_id: String) -> Self {
        Self {
            protocol_version: 1,
            operation_id,
            outcome: ManagedLanguageInstallOutcome::Failed,
            failure: Some(ManagedInstallError::StorageFailed),
            installation: None,
        }
    }
}

pub(crate) struct ManagedLanguageInstallWork {
    operation_id: String,
    tasks: ManagedInstallationTaskRegistry,
    work: ManagedConfirmedInstall,
}

impl ManagedLanguageInstallWork {
    pub(crate) fn started(&self) -> ManagedLanguageInstallStarted {
        ManagedLanguageInstallStarted {
            protocol_version: 1,
            operation_id: self.operation_id.clone(),
        }
    }

    pub(crate) fn execute(self) -> ManagedLanguageInstallCompletion {
        let result = self.tasks.execute_install_blocking(self.work);
        let installation = self.tasks.snapshot().ok();
        let (outcome, failure) = match result {
            Ok(_) => (ManagedLanguageInstallOutcome::Completed, None),
            Err(ManagedInstallError::Cancelled | ManagedInstallError::NotFound) => (
                ManagedLanguageInstallOutcome::Cancelled,
                Some(ManagedInstallError::Cancelled),
            ),
            Err(error) => (ManagedLanguageInstallOutcome::Failed, Some(error)),
        };
        let (outcome, failure) = if installation.is_none() {
            (
                ManagedLanguageInstallOutcome::Failed,
                Some(ManagedInstallError::StorageFailed),
            )
        } else {
            (outcome, failure)
        };
        ManagedLanguageInstallCompletion {
            protocol_version: 1,
            operation_id: self.operation_id,
            outcome,
            failure,
            installation,
        }
    }
}

pub(crate) struct ManagedLanguageInstallationState {
    state: ManagedLanguageInstallationAvailability,
}

enum ManagedLanguageInstallationAvailability {
    Available {
        executor: ManagedInstallationExecutor,
        tasks: RwLock<ManagedRecipeTasks>,
        platform: &'static str,
        target: &'static str,
    },
    Unavailable(ManagedInstallError),
}

struct ManagedRecipeTasks {
    installation_generation: u64,
    registry: ManagedInstallationTaskRegistry,
}

impl ManagedLanguageInstallationState {
    pub(crate) fn open(
        app: &tauri::AppHandle,
        installation_generation: u64,
        recipes: ManagedRecipeRegistry,
    ) -> Self {
        Self {
            state: Self::open_available(app, installation_generation, recipes)
                .unwrap_or_else(ManagedLanguageInstallationAvailability::Unavailable),
        }
    }

    fn open_available(
        app: &tauri::AppHandle,
        installation_generation: u64,
        recipes: ManagedRecipeRegistry,
    ) -> Result<ManagedLanguageInstallationAvailability, ManagedInstallError> {
        let root = app
            .path()
            .app_local_data_dir()
            .map_err(|_| ManagedInstallError::StorageFailed)?
            .join(STORE_DIRECTORY);
        let (platform, target) = native_environment(std::env::consts::OS, std::env::consts::ARCH)
            .ok_or(ManagedInstallError::InvalidRequest)?;
        let epoch = format!(
            "host-{}-{}",
            std::process::id(),
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap_or_default()
                .as_millis()
        );
        let executor = ManagedInstallationExecutor::open(root, epoch)?;
        let tasks = ManagedInstallationTaskRegistry::new(executor.clone(), recipes);
        Ok(ManagedLanguageInstallationAvailability::Available {
            executor,
            tasks: RwLock::new(ManagedRecipeTasks {
                installation_generation,
                registry: tasks,
            }),
            platform,
            target,
        })
    }

    /// Replace the complete trusted recipe set as one host-owned transaction. Every review and
    /// active job from the previous package identities is revoked before the new set is visible.
    pub(crate) fn replace_recipes(
        &self,
        installation_generation: u64,
        recipes: ManagedRecipeRegistry,
    ) -> Result<(), ManagedInstallError> {
        match &self.state {
            ManagedLanguageInstallationAvailability::Available {
                executor, tasks, ..
            } => {
                let mut current = tasks
                    .write()
                    .map_err(|_| ManagedInstallError::StorageFailed)?;
                if installation_generation < current.installation_generation {
                    return Ok(());
                }
                if installation_generation == current.installation_generation
                    && current.registry.recipes_match(&recipes)
                {
                    return Ok(());
                }
                let revocation = current.registry.revoke_all();
                *current = ManagedRecipeTasks {
                    installation_generation,
                    registry: ManagedInstallationTaskRegistry::new(executor.clone(), recipes),
                };
                revocation
            }
            ManagedLanguageInstallationAvailability::Unavailable(error) => Err(*error),
        }
    }

    fn current_tasks(
        &self,
    ) -> Result<(ManagedInstallationTaskRegistry, &'static str, &'static str), ManagedInstallError>
    {
        match &self.state {
            ManagedLanguageInstallationAvailability::Available {
                tasks,
                platform,
                target,
                ..
            } => Ok((
                tasks
                    .read()
                    .map_err(|_| ManagedInstallError::StorageFailed)?
                    .registry
                    .clone(),
                platform,
                target,
            )),
            ManagedLanguageInstallationAvailability::Unavailable(error) => Err(*error),
        }
    }

    pub(crate) fn environment(&self) -> Result<ManagedLanguageEnvironment, ManagedInstallError> {
        let (tasks, platform, target) = self.current_tasks()?;
        let installation = tasks.snapshot()?;
        Ok(ManagedLanguageEnvironment {
            protocol_version: 1,
            platform,
            target,
            installation,
        })
    }

    pub(crate) fn recipe_catalog(
        &self,
        authority: &ManagementAuthority,
    ) -> Result<ManagedLanguageRecipeCatalog, ManagedInstallError> {
        let (tasks, _, target) = self.current_tasks()?;
        let recipes = tasks
            .recipe_summaries(authority, target)?
            .into_iter()
            .map(ManagedLanguageRecipeSummary::from)
            .collect();
        Ok(ManagedLanguageRecipeCatalog {
            protocol_version: 1,
            target,
            recipes,
        })
    }

    pub(crate) fn prepare_install(
        &self,
        authority: &ManagementAuthority,
        server_id: String,
        recipe_digest: String,
        now: Instant,
    ) -> Result<ManagedLanguageInstallReview, ManagedInstallError> {
        let (tasks, _, target) = self.current_tasks()?;
        let reference = ManagedRecipeReference {
            server: ManagedServerId {
                plugin_id: authority.plugin_id.clone(),
                server_id,
            },
            target: target.into(),
            recipe_digest,
        };
        let details = tasks.prepare_install(authority, &reference, now)?;
        Ok(ManagedLanguageInstallReview {
            protocol_version: 1,
            review_id: details.review.id,
            kind: details.review.kind,
            artifact: details.review.artifact,
            index_revision: details.review.index_revision,
            download_bytes: details.review.download_bytes,
            expanded_bytes: details.review.expanded_bytes,
            recipe: details.recipe.into(),
            notice_text: details.notice_text,
        })
    }

    pub(crate) fn confirm_install(
        &self,
        authority: &ManagementAuthority,
        review_id: &str,
        now: Instant,
    ) -> Result<ManagedLanguageInstallWork, ManagedInstallError> {
        let (tasks, _, _) = self.current_tasks()?;
        let work = tasks.confirm_install(authority, review_id, now)?;
        Ok(ManagedLanguageInstallWork {
            operation_id: work.operation_id().to_owned(),
            tasks,
            work,
        })
    }

    pub(crate) fn cancel_review(
        &self,
        authority: &ManagementAuthority,
        review_id: &str,
    ) -> Result<(), ManagedInstallError> {
        self.current_tasks()?.0.cancel_review(authority, review_id)
    }

    pub(crate) fn cancel_install(
        &self,
        authority: &ManagementAuthority,
        operation_id: &str,
    ) -> Result<(), ManagedInstallError> {
        self.current_tasks()?
            .0
            .cancel_install(authority, operation_id)
    }

    pub(crate) fn revoke_plugin_window(
        &self,
        plugin_id: &str,
        window_id: &str,
    ) -> Result<(), ManagedInstallError> {
        self.current_tasks()?
            .0
            .revoke_plugin_window(plugin_id, window_id)
    }

    pub(crate) fn revoke_plugin(&self, plugin_id: &str) -> Result<(), ManagedInstallError> {
        self.current_tasks()?.0.revoke_plugin(plugin_id)
    }

    pub(crate) fn revoke_window(&self, window_id: &str) -> Result<(), ManagedInstallError> {
        self.current_tasks()?.0.revoke_window(window_id)
    }
}

fn serialize_notice_text<S>(value: &Arc<str>, serializer: S) -> Result<S::Ok, S::Error>
where
    S: Serializer,
{
    serializer.serialize_str(value)
}

impl From<ManagedRecipeSummary> for ManagedLanguageRecipeSummary {
    fn from(summary: ManagedRecipeSummary) -> Self {
        Self {
            reference: ManagedLanguageRecipeReference {
                server: summary.reference.server,
                target: summary.reference.target,
                recipe_digest: summary.reference.recipe_digest,
            },
            version: summary.version,
            archive_digest: summary.archive_digest,
            content_digest: summary.content_digest,
            download_bytes: summary.download_bytes,
            expanded_bytes: summary.expanded_bytes,
            source: summary.source,
            license: ManagedLanguageRecipeLicense {
                expression: summary.license.expression,
                notice_url: summary.license.notice_url,
                notice_digest: summary.license.notice_digest,
            },
        }
    }
}

fn native_environment(os: &str, architecture: &str) -> Option<(&'static str, &'static str)> {
    match (os, architecture) {
        ("macos", "aarch64") => Some(("macos-arm64", "aarch64-apple-darwin")),
        ("macos", "x86_64") => Some(("macos-x64", "x86_64-apple-darwin")),
        ("linux", "aarch64") => Some(("linux-arm64", "aarch64-unknown-linux-gnu")),
        ("linux", "x86_64") => Some(("linux-x64", "x86_64-unknown-linux-gnu")),
        ("windows", "aarch64") => Some(("windows-arm64", "aarch64-pc-windows-msvc")),
        ("windows", "x86_64") => Some(("windows-x64", "x86_64-pc-windows-msvc")),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::{
        ManagedInstallError, ManagedInstallationExecutor, ManagedInstallationTaskRegistry,
        ManagedLanguageInstallationAvailability, ManagedLanguageInstallationState,
        ManagedRecipeRegistry, ManagedRecipeTasks, ManagementAuthority, native_environment,
    };
    use asterlyn_language_service::management::{
        MANAGED_INSTALL_RECIPE_SCHEMA_VERSION, ManagedArchiveFormat, ManagedInstallRecipeSpec,
        ManagedRecipeCatalogEntry, ManagedRecipeLicense, ManagedServerId,
    };
    use sha2::{Digest, Sha256};
    use std::{sync::RwLock, time::Instant};

    const NOTICE: &str = "fixture license notice\n";

    fn hash(value: &[u8]) -> String {
        format!("sha256:{:x}", Sha256::digest(value))
    }

    fn recipe_registry() -> ManagedRecipeRegistry {
        let mut spec = ManagedInstallRecipeSpec {
            schema_version: MANAGED_INSTALL_RECIPE_SCHEMA_VERSION,
            server: ManagedServerId {
                plugin_id: "dev.asterlyn.lsp-manager".into(),
                server_id: "rust".into(),
            },
            version: "1.0.0".into(),
            target: "aarch64-apple-darwin".into(),
            recipe_digest: hash(b"placeholder"),
            archive_digest: hash(b"archive"),
            content_digest: hash(b"content"),
            source: "https://downloads.example.com/server.gz".into(),
            allowed_redirect_origins: Vec::new(),
            format: ManagedArchiveFormat::Gzip {
                output_path: "bin/server".into(),
                executable: true,
            },
            download_bytes: 100,
            expanded_bytes: 200,
            license: ManagedRecipeLicense {
                expression: "MIT".into(),
                notice_url: "https://github.com/example/server/blob/v1/LICENSE".into(),
                notice_digest: hash(NOTICE.as_bytes()),
            },
        };
        spec.recipe_digest = spec.calculated_digest().expect("recipe digest");
        ManagedRecipeRegistry::admit([ManagedRecipeCatalogEntry {
            plugin_version: "1.0.0".into(),
            package_digest: hash(b"plugin-package"),
            spec,
            notice_text: NOTICE.into(),
        }])
        .expect("registered recipe")
    }

    #[test]
    fn maps_only_catalog_supported_native_targets() {
        assert_eq!(
            native_environment("macos", "aarch64"),
            Some(("macos-arm64", "aarch64-apple-darwin"))
        );
        assert_eq!(
            native_environment("windows", "x86_64"),
            Some(("windows-x64", "x86_64-pc-windows-msvc"))
        );
        assert_eq!(native_environment("freebsd", "x86_64"), None);
        assert_eq!(native_environment("linux", "riscv64"), None);
    }

    #[test]
    fn unavailable_installation_facts_do_not_require_a_coordinator() {
        let state = ManagedLanguageInstallationState {
            state: ManagedLanguageInstallationAvailability::Unavailable(
                ManagedInstallError::StorageFailed,
            ),
        };
        assert_eq!(
            state.environment().unwrap_err(),
            ManagedInstallError::StorageFailed
        );
    }

    #[test]
    fn desktop_state_owns_an_empty_host_recipe_task_registry() {
        let directory = tempfile::tempdir().expect("temporary installation store");
        let executor = ManagedInstallationExecutor::open(
            directory.path().join("managed-language"),
            "desktop-empty-registry".into(),
        )
        .expect("installation executor");
        let tasks = ManagedInstallationTaskRegistry::new(
            executor.clone(),
            ManagedRecipeRegistry::default(),
        );
        let state = ManagedLanguageInstallationState {
            state: ManagedLanguageInstallationAvailability::Available {
                executor,
                tasks: RwLock::new(ManagedRecipeTasks {
                    installation_generation: 1,
                    registry: tasks,
                }),
                platform: "macos-arm64",
                target: "aarch64-apple-darwin",
            },
        };

        let environment = state.environment().expect("managed environment");
        assert!(environment.installation.artifacts.is_empty());
        let ManagedLanguageInstallationAvailability::Available { target, .. } = &state.state else {
            panic!("expected available managed installation state");
        };
        let authority = ManagementAuthority {
            window_id: "main".into(),
            activation: 1,
            plugin_id: "dev.asterlyn.lsp-manager".into(),
            plugin_version: "1.0.0".into(),
            package_digest:
                "sha256:0000000000000000000000000000000000000000000000000000000000000000".into(),
            enabled: true,
            may_manage: true,
        };
        assert!(
            state
                .recipe_catalog(&authority)
                .expect("empty registered recipe catalog")
                .recipes
                .is_empty()
        );
        assert_eq!(target, &"aarch64-apple-darwin");
        assert!(matches!(
            state.prepare_install(
                &authority,
                "rust".into(),
                "sha256:1111111111111111111111111111111111111111111111111111111111111111".into(),
                Instant::now(),
            ),
            Err(ManagedInstallError::NotFound)
        ));
    }

    #[test]
    fn confirmed_desktop_work_runs_once_and_publishes_a_terminal_snapshot() {
        let directory = tempfile::tempdir().expect("temporary installation store");
        let executor = ManagedInstallationExecutor::open(
            directory.path().join("managed-language"),
            "desktop-confirmed-work".into(),
        )
        .expect("installation executor");
        let tasks = ManagedInstallationTaskRegistry::new(executor.clone(), recipe_registry());
        let state = ManagedLanguageInstallationState {
            state: ManagedLanguageInstallationAvailability::Available {
                executor,
                tasks: RwLock::new(ManagedRecipeTasks {
                    installation_generation: 1,
                    registry: tasks,
                }),
                platform: "macos-arm64",
                target: "aarch64-apple-darwin",
            },
        };
        let authority = ManagementAuthority {
            window_id: "main".into(),
            activation: 1,
            plugin_id: "dev.asterlyn.lsp-manager".into(),
            plugin_version: "1.0.0".into(),
            package_digest: hash(b"plugin-package"),
            enabled: true,
            may_manage: true,
        };
        let recipe = state
            .recipe_catalog(&authority)
            .expect("recipe catalog")
            .recipes
            .pop()
            .expect("registered recipe");
        let review = state
            .prepare_install(
                &authority,
                recipe.reference.server.server_id.clone(),
                recipe.reference.recipe_digest.clone(),
                Instant::now(),
            )
            .expect("install review");
        assert_eq!(
            serde_json::to_value(&review).expect("serialized review")["noticeText"],
            NOTICE
        );
        let work = state
            .confirm_install(&authority, &review.review_id, Instant::now())
            .expect("confirmed work");
        let started = work.started();
        state
            .cancel_install(&authority, started.operation_id())
            .expect("cancel confirmed work");
        let completion = serde_json::to_value(work.execute()).expect("serialized completion");
        assert_eq!(completion["operationId"], started.operation_id());
        assert_eq!(completion["outcome"], "cancelled");
        assert_eq!(completion["failure"], "cancelled");
        assert_eq!(
            completion["installation"]["operations"][0]["phase"],
            "cancelled"
        );
    }

    #[test]
    fn recipe_replacement_is_atomic_and_revokes_old_reviews() {
        let directory = tempfile::tempdir().expect("temporary installation store");
        let executor = ManagedInstallationExecutor::open(
            directory.path().join("managed-language"),
            "desktop-recipe-replacement".into(),
        )
        .expect("installation executor");
        let tasks = ManagedInstallationTaskRegistry::new(executor.clone(), recipe_registry());
        let state = ManagedLanguageInstallationState {
            state: ManagedLanguageInstallationAvailability::Available {
                executor,
                tasks: RwLock::new(ManagedRecipeTasks {
                    installation_generation: 10,
                    registry: tasks,
                }),
                platform: "macos-arm64",
                target: "aarch64-apple-darwin",
            },
        };
        let authority = ManagementAuthority {
            window_id: "main".into(),
            activation: 1,
            plugin_id: "dev.asterlyn.lsp-manager".into(),
            plugin_version: "1.0.0".into(),
            package_digest: hash(b"plugin-package"),
            enabled: true,
            may_manage: true,
        };
        let recipe = state
            .recipe_catalog(&authority)
            .unwrap()
            .recipes
            .pop()
            .unwrap();
        let review = state
            .prepare_install(
                &authority,
                recipe.reference.server.server_id.clone(),
                recipe.reference.recipe_digest.clone(),
                Instant::now(),
            )
            .unwrap();

        state.replace_recipes(10, recipe_registry()).unwrap();
        let still_valid = state
            .confirm_install(&authority, &review.review_id, Instant::now())
            .expect("unchanged catalog keeps its review");
        let operation_id = still_valid.started().operation_id().to_owned();
        state.cancel_install(&authority, &operation_id).unwrap();
        assert_eq!(
            serde_json::to_value(still_valid.execute()).unwrap()["outcome"],
            "cancelled"
        );
        let replaced_review = state
            .prepare_install(
                &authority,
                recipe.reference.server.server_id,
                recipe.reference.recipe_digest,
                Instant::now(),
            )
            .unwrap();

        state
            .replace_recipes(11, ManagedRecipeRegistry::default())
            .unwrap();
        assert!(state.recipe_catalog(&authority).unwrap().recipes.is_empty());
        assert!(matches!(
            state.confirm_install(&authority, &replaced_review.review_id, Instant::now()),
            Err(ManagedInstallError::StaleReview)
        ));
        state.replace_recipes(10, recipe_registry()).unwrap();
        assert!(state.recipe_catalog(&authority).unwrap().recipes.is_empty());
    }
}
