// Generated from native catalog models. Run npm run protocol:catalog. Do not edit.
export type LanguageServerRecipe = {
  readonly "allowedRedirectOrigins": ReadonlyArray<string>;
  readonly "archiveDigest": string;
  readonly "contentDigest": string;
  readonly "downloadBytes": number;
  readonly "expandedBytes": number;
  readonly "format": LanguageServerRecipeArchiveFormat;
  readonly "license": LanguageServerRecipeLicense;
  readonly "recipeDigest": string;
  readonly "serverId": string;
  readonly "source": string;
  readonly "target": LanguageServerRecipeTarget;
  readonly "version": string;
};

export type LanguageServerRecipeArchiveFormat = ({
  readonly "kind": "tar-gzip";
}) | ({
  readonly "kind": "zip";
}) | ({
  readonly "executable": boolean;
  readonly "kind": "gzip";
  readonly "outputPath": string;
});

export type LanguageServerRecipeLicense = {
  readonly "expression": string;
  readonly "noticeDigest": string;
  readonly "noticeFile": string;
  readonly "noticeUrl": string;
};

export type LanguageServerRecipes = {
  readonly "recipes": ReadonlyArray<LanguageServerRecipe>;
  readonly "schemaVersion": number;
};

export type LanguageServerRecipeTarget = "aarch64-apple-darwin" | "x86_64-apple-darwin" | "aarch64-unknown-linux-gnu" | "x86_64-unknown-linux-gnu" | "aarch64-pc-windows-msvc" | "x86_64-pc-windows-msvc";
