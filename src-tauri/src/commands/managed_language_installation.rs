use asterlyn_language_service::management::{
    MANAGED_INSTALL_RECIPE_SCHEMA_VERSION, ManagedArchiveFormat, ManagedInstallError,
    ManagedInstallRecipeSpec, ManagedRecipeCatalogEntry, ManagedRecipeLicense,
    ManagedRecipeRegistry, ManagedServerId, ManagementAuthority,
};
use asterlyn_plugin_marketplace::PluginInstallationSnapshot;
use asterlyn_plugin_package::language_recipes::LanguageServerRecipeArchiveFormat;
use std::time::Instant;
use tauri::{Emitter, Manager, State, WebviewWindow};

use crate::application::{
    ActiveWorkspaces, ManagedLanguageEnvironment, ManagedLanguageInstallCompletion,
    ManagedLanguageInstallReview, ManagedLanguageInstallStarted, ManagedLanguageInstallationState,
    ManagedLanguageRecipeCatalog, PluginMarketplaceCoordinator,
};

use super::{
    plugin_marketplace::installation_store,
    plugin_marketplace_verification::inspect_verified_installed_package,
    plugin_runtime::select_installed_plugin,
};

pub(crate) const MANAGED_LANGUAGE_INSTALLATION_EVENT: &str =
    "asterlyn://managed-language-installation-event";

pub(crate) fn load_managed_recipe_registry(
    app: &tauri::AppHandle,
    snapshot: &PluginInstallationSnapshot,
) -> Result<ManagedRecipeRegistry, String> {
    let mut entries = Vec::new();
    for plugin in snapshot.plugins.iter().filter(|plugin| plugin.enabled) {
        let selection = select_installed_plugin(snapshot, &plugin.plugin_id)?;
        let report = inspect_verified_installed_package(
            app,
            &plugin.plugin_id,
            &selection.repository,
            &selection.version,
            &selection.package_digest,
            Some(&selection.content_digest),
        )?;
        let Some(recipes) = report.management_manifest.language_server_recipes.as_ref() else {
            continue;
        };
        entries.extend(managed_recipe_entries(
            &plugin.plugin_id,
            &selection.version,
            &selection.package_digest,
            recipes,
            &report.managed_recipe_notices,
        )?);
    }
    ManagedRecipeRegistry::admit(entries)
        .map_err(|error| format!("managed language recipe catalog was rejected: {error:?}"))
}

fn managed_recipe_entries(
    plugin_id: &str,
    plugin_version: &str,
    package_digest: &str,
    recipes: &asterlyn_plugin_package::language_recipes::LanguageServerRecipes,
    notices: &std::collections::BTreeMap<String, String>,
) -> Result<Vec<ManagedRecipeCatalogEntry>, String> {
    recipes
        .recipes
        .iter()
        .map(|recipe| {
            let notice_text = notices
                .get(&recipe.license.notice_file)
                .cloned()
                .ok_or_else(|| {
                    format!("managed language recipe notice is unavailable for {plugin_id}")
                })?;
            Ok(ManagedRecipeCatalogEntry {
                plugin_version: plugin_version.into(),
                package_digest: package_digest.into(),
                spec: ManagedInstallRecipeSpec {
                    schema_version: MANAGED_INSTALL_RECIPE_SCHEMA_VERSION,
                    server: ManagedServerId {
                        plugin_id: plugin_id.into(),
                        server_id: recipe.server_id.clone(),
                    },
                    version: recipe.version.clone(),
                    target: recipe.target.as_str().into(),
                    recipe_digest: recipe.recipe_digest.clone(),
                    archive_digest: recipe.archive_digest.clone(),
                    content_digest: recipe.content_digest.clone(),
                    source: recipe.source.clone(),
                    allowed_redirect_origins: recipe.allowed_redirect_origins.clone(),
                    format: managed_archive_format(&recipe.format),
                    download_bytes: recipe.download_bytes,
                    expanded_bytes: recipe.expanded_bytes,
                    license: ManagedRecipeLicense {
                        expression: recipe.license.expression.clone(),
                        notice_url: recipe.license.notice_url.clone(),
                        notice_digest: recipe.license.notice_digest.clone(),
                    },
                },
                notice_text,
            })
        })
        .collect()
}

pub(crate) fn refresh_managed_recipe_registry(
    app: &tauri::AppHandle,
    snapshot: &PluginInstallationSnapshot,
) {
    let (recipes, load_error) = match load_managed_recipe_registry(app, snapshot) {
        Ok(recipes) => (recipes, None),
        Err(error) => (ManagedRecipeRegistry::default(), Some(error)),
    };
    let replace_error = app
        .state::<ManagedLanguageInstallationState>()
        .replace_recipes(snapshot.generation, recipes)
        .err()
        .map(|error| format!("{error:?}"));
    if let Some(reason) = load_error.or(replace_error) {
        app.state::<crate::application::DiagnosticsLog>().record(
            "warn",
            "language-services",
            "managed-recipes.refresh-failed",
            None,
            serde_json::json!({"reason": reason.chars().take(512).collect::<String>()}),
        );
    }
}

fn managed_archive_format(format: &LanguageServerRecipeArchiveFormat) -> ManagedArchiveFormat {
    match format {
        LanguageServerRecipeArchiveFormat::TarGzip => ManagedArchiveFormat::TarGzip,
        LanguageServerRecipeArchiveFormat::Zip => ManagedArchiveFormat::Zip,
        LanguageServerRecipeArchiveFormat::Gzip {
            output_path,
            executable,
        } => ManagedArchiveFormat::Gzip {
            output_path: output_path.clone(),
            executable: *executable,
        },
    }
}

#[tauri::command]
pub(crate) fn read_managed_language_environment(
    state: State<'_, ManagedLanguageInstallationState>,
) -> Result<ManagedLanguageEnvironment, ManagedInstallError> {
    state.environment()
}

#[tauri::command]
pub(crate) fn list_managed_language_recipes(
    plugin_id: String,
    window: WebviewWindow,
    app: tauri::AppHandle,
    active: State<'_, ActiveWorkspaces>,
    marketplace: State<'_, PluginMarketplaceCoordinator>,
    state: State<'_, ManagedLanguageInstallationState>,
) -> Result<ManagedLanguageRecipeCatalog, ManagedInstallError> {
    let authority = resolve_management_authority(
        &app,
        &active,
        &marketplace,
        window.label(),
        &plugin_id,
        None,
    )?;
    state.recipe_catalog(&authority)
}

#[tauri::command]
// Tauri injects the window and three host-owned state handles beside the bounded request fields.
#[allow(clippy::too_many_arguments)]
pub(crate) fn prepare_managed_language_install(
    plugin_id: String,
    server_id: String,
    recipe_digest: String,
    window: WebviewWindow,
    app: tauri::AppHandle,
    active: State<'_, ActiveWorkspaces>,
    marketplace: State<'_, PluginMarketplaceCoordinator>,
    state: State<'_, ManagedLanguageInstallationState>,
) -> Result<ManagedLanguageInstallReview, ManagedInstallError> {
    let authority = resolve_management_authority(
        &app,
        &active,
        &marketplace,
        window.label(),
        &plugin_id,
        Some(&server_id),
    )?;
    state.prepare_install(&authority, server_id, recipe_digest, Instant::now())
}

#[tauri::command]
pub(crate) fn confirm_managed_language_install(
    plugin_id: String,
    review_id: String,
    window: WebviewWindow,
    app: tauri::AppHandle,
    active: State<'_, ActiveWorkspaces>,
    marketplace: State<'_, PluginMarketplaceCoordinator>,
    state: State<'_, ManagedLanguageInstallationState>,
) -> Result<ManagedLanguageInstallStarted, ManagedInstallError> {
    if !management_opaque(&review_id, 128) {
        return Err(ManagedInstallError::InvalidRequest);
    }
    let authority = resolve_management_authority(
        &app,
        &active,
        &marketplace,
        window.label(),
        &plugin_id,
        None,
    )?;
    let work = state.confirm_install(&authority, &review_id, Instant::now())?;
    let started = work.started();
    let operation_id = started.operation_id().to_owned();
    let event_app = app.clone();
    let event_window = window.label().to_owned();
    tauri::async_runtime::spawn(async move {
        let completion = match tauri::async_runtime::spawn_blocking(move || work.execute()).await {
            Ok(completion) => completion,
            Err(_) => ManagedLanguageInstallCompletion::worker_failed(operation_id),
        };
        let _ = event_app.emit_to(
            &event_window,
            MANAGED_LANGUAGE_INSTALLATION_EVENT,
            completion,
        );
    });
    Ok(started)
}

#[tauri::command]
pub(crate) fn cancel_managed_language_install_review(
    plugin_id: String,
    review_id: String,
    window: WebviewWindow,
    app: tauri::AppHandle,
    active: State<'_, ActiveWorkspaces>,
    marketplace: State<'_, PluginMarketplaceCoordinator>,
    state: State<'_, ManagedLanguageInstallationState>,
) -> Result<(), ManagedInstallError> {
    if !management_opaque(&review_id, 128) {
        return Err(ManagedInstallError::InvalidRequest);
    }
    let authority = resolve_management_authority(
        &app,
        &active,
        &marketplace,
        window.label(),
        &plugin_id,
        None,
    )?;
    state.cancel_review(&authority, &review_id)
}

#[tauri::command]
pub(crate) fn cancel_managed_language_install(
    plugin_id: String,
    operation_id: String,
    window: WebviewWindow,
    app: tauri::AppHandle,
    active: State<'_, ActiveWorkspaces>,
    marketplace: State<'_, PluginMarketplaceCoordinator>,
    state: State<'_, ManagedLanguageInstallationState>,
) -> Result<(), ManagedInstallError> {
    if !management_opaque(&operation_id, 128) {
        return Err(ManagedInstallError::InvalidRequest);
    }
    let authority = resolve_management_authority(
        &app,
        &active,
        &marketplace,
        window.label(),
        &plugin_id,
        None,
    )?;
    state.cancel_install(&authority, &operation_id)
}

fn resolve_management_authority(
    app: &tauri::AppHandle,
    active: &ActiveWorkspaces,
    marketplace: &PluginMarketplaceCoordinator,
    window_label: &str,
    plugin_id: &str,
    declared_server: Option<&str>,
) -> Result<ManagementAuthority, ManagedInstallError> {
    if !management_identifier(plugin_id, 160)
        || declared_server.is_some_and(|server| !management_identifier(server, 128))
    {
        return Err(ManagedInstallError::InvalidRequest);
    }
    let activation = active
        .activation_token(window_label)
        .map_err(|_| ManagedInstallError::PermissionDenied)?;
    let identity = marketplace
        .run(|| {
            let resolved = (|| {
                let snapshot = installation_store(app)
                    .map_err(|_| ManagedInstallError::StorageFailed)?
                    .snapshot()
                    .map_err(|_| ManagedInstallError::StorageFailed)?;
                let selection = select_installed_plugin(&snapshot, plugin_id)
                    .map_err(|_| ManagedInstallError::PermissionDenied)?;
                let report = inspect_verified_installed_package(
                    app,
                    plugin_id,
                    &selection.repository,
                    &selection.version,
                    &selection.package_digest,
                    Some(&selection.content_digest),
                )
                .map_err(|_| ManagedInstallError::IntegrityMismatch)?;
                let catalog = report
                    .management_manifest
                    .language_server_catalog
                    .ok_or(ManagedInstallError::PermissionDenied)?;
                if declared_server.is_some_and(|server| {
                    !catalog
                        .servers
                        .iter()
                        .any(|candidate| candidate.id == server)
                }) {
                    return Err(ManagedInstallError::NotFound);
                }
                Ok::<_, ManagedInstallError>((selection.version, selection.package_digest))
            })();
            Ok::<_, String>(resolved)
        })
        .map_err(|_| ManagedInstallError::StorageFailed)??;
    if active
        .activation_token(window_label)
        .map_err(|_| ManagedInstallError::PermissionDenied)?
        != activation
    {
        return Err(ManagedInstallError::StateChanged);
    }
    Ok(ManagementAuthority {
        window_id: window_label.into(),
        activation,
        plugin_id: plugin_id.into(),
        plugin_version: identity.0,
        package_digest: identity.1,
        enabled: true,
        // Only the first-party Tauri route creates this authority. Static catalog
        // metadata remains unable to invoke management from plugin runtime code.
        may_manage: true,
    })
}

fn management_identifier(value: &str, maximum: usize) -> bool {
    !value.is_empty()
        && value.len() <= maximum
        && value.as_bytes()[0].is_ascii_lowercase()
        && value.bytes().all(|byte| {
            byte.is_ascii_lowercase() || byte.is_ascii_digit() || matches!(byte, b'.' | b'-')
        })
}

fn management_opaque(value: &str, maximum: usize) -> bool {
    !value.is_empty()
        && value.len() <= maximum
        && value
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'.' | b'_' | b'-'))
}

#[cfg(test)]
mod tests {
    use super::{managed_recipe_entries, management_identifier, management_opaque};
    use asterlyn_language_service::management::{
        MANAGED_INSTALL_RECIPE_SCHEMA_VERSION, ManagedArchiveFormat, ManagedInstallRecipeSpec,
        ManagedRecipeLicense, ManagedRecipeRegistry, ManagedServerId, ManagementAuthority,
    };
    use asterlyn_plugin_package::language_recipes::{
        LanguageServerRecipe, LanguageServerRecipeArchiveFormat, LanguageServerRecipeLicense,
        LanguageServerRecipeTarget, LanguageServerRecipes,
    };
    use sha2::{Digest, Sha256};
    use std::collections::BTreeMap;

    #[test]
    fn management_identity_accepts_only_bounded_catalog_identifiers() {
        assert!(management_identifier("dev.asterlyn.lsp", 160));
        assert!(management_identifier("android-jvm", 128));
        assert!(!management_identifier("Dev.asterlyn.lsp", 160));
        assert!(!management_identifier("dev_asterlyn_lsp", 160));
        assert!(!management_identifier(
            &format!("a{}", "b".repeat(160)),
            160
        ));
        assert!(management_opaque("review-1", 128));
        assert!(!management_opaque("review/1", 128));
    }

    #[test]
    fn plugin_recipe_adapter_recalculates_the_complete_native_digest() {
        let notice = "fixture upstream notice\n";
        let hash = |value: &[u8]| format!("sha256:{:x}", Sha256::digest(value));
        let mut expected = ManagedInstallRecipeSpec {
            schema_version: MANAGED_INSTALL_RECIPE_SCHEMA_VERSION,
            server: ManagedServerId {
                plugin_id: "dev.asterlyn.lsp".into(),
                server_id: "rust-analyzer".into(),
            },
            version: "2026.11.6".into(),
            target: "aarch64-apple-darwin".into(),
            recipe_digest: hash(b"placeholder"),
            archive_digest: hash(b"archive"),
            content_digest: hash(b"content"),
            source: "https://downloads.example.com/rust-analyzer.gz".into(),
            allowed_redirect_origins: vec!["https://cdn.example.com".into()],
            format: ManagedArchiveFormat::Gzip {
                output_path: "bin/rust-analyzer".into(),
                executable: true,
            },
            download_bytes: 1024,
            expanded_bytes: 4096,
            license: ManagedRecipeLicense {
                expression: "MIT OR Apache-2.0".into(),
                notice_url: "https://github.com/example/rust-analyzer/blob/v1/LICENSE".into(),
                notice_digest: hash(notice.as_bytes()),
            },
        };
        expected.recipe_digest = expected.calculated_digest().unwrap();
        let recipes = LanguageServerRecipes {
            schema_version: 1,
            recipes: vec![LanguageServerRecipe {
                server_id: "rust-analyzer".into(),
                version: expected.version.clone(),
                target: LanguageServerRecipeTarget::MacosArm64,
                recipe_digest: expected.recipe_digest.clone(),
                archive_digest: expected.archive_digest.clone(),
                content_digest: expected.content_digest.clone(),
                source: expected.source.clone(),
                allowed_redirect_origins: expected.allowed_redirect_origins.clone(),
                format: LanguageServerRecipeArchiveFormat::Gzip {
                    output_path: "bin/rust-analyzer".into(),
                    executable: true,
                },
                download_bytes: expected.download_bytes,
                expanded_bytes: expected.expanded_bytes,
                license: LanguageServerRecipeLicense {
                    expression: expected.license.expression.clone(),
                    notice_url: expected.license.notice_url.clone(),
                    notice_digest: expected.license.notice_digest.clone(),
                    notice_file: "notices/rust-analyzer-LICENSE".into(),
                },
            }],
        };
        let package_digest = hash(b"plugin-package");
        let notices = BTreeMap::from([("notices/rust-analyzer-LICENSE".into(), notice.into())]);
        let registry = ManagedRecipeRegistry::admit(
            managed_recipe_entries(
                "dev.asterlyn.lsp",
                "0.4.0",
                &package_digest,
                &recipes,
                &notices,
            )
            .unwrap(),
        )
        .unwrap();
        let authority = ManagementAuthority {
            window_id: "main".into(),
            activation: 1,
            plugin_id: "dev.asterlyn.lsp".into(),
            plugin_version: "0.4.0".into(),
            package_digest,
            enabled: true,
            may_manage: true,
        };
        assert_eq!(
            registry
                .summaries(&authority, "aarch64-apple-darwin")
                .unwrap()[0]
                .reference
                .recipe_digest,
            expected.recipe_digest
        );

        let mut changed = recipes;
        changed.recipes[0].download_bytes += 1;
        assert!(
            ManagedRecipeRegistry::admit(
                managed_recipe_entries(
                    "dev.asterlyn.lsp",
                    "0.4.0",
                    &authority.package_digest,
                    &changed,
                    &notices,
                )
                .unwrap(),
            )
            .is_err()
        );
    }
}
