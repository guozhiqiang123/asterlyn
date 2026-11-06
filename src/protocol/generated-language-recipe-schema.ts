// Generated from native catalog models. Run npm run protocol:catalog. Do not edit.
export const LANGUAGE_RECIPE_SCHEMA = {
  "$schema": "http://json-schema.org/draft-07/schema#",
  "additionalProperties": false,
  "definitions": {
    "LanguageServerRecipe": {
      "additionalProperties": false,
      "properties": {
        "allowedRedirectOrigins": {
          "items": {
            "type": "string"
          },
          "maxItems": 8,
          "type": "array"
        },
        "archiveDigest": {
          "type": "string"
        },
        "contentDigest": {
          "type": "string"
        },
        "downloadBytes": {
          "format": "uint64",
          "minimum": 0,
          "type": "integer"
        },
        "expandedBytes": {
          "format": "uint64",
          "minimum": 0,
          "type": "integer"
        },
        "format": {
          "$ref": "#/definitions/LanguageServerRecipeArchiveFormat"
        },
        "license": {
          "$ref": "#/definitions/LanguageServerRecipeLicense"
        },
        "recipeDigest": {
          "type": "string"
        },
        "serverId": {
          "type": "string"
        },
        "source": {
          "type": "string"
        },
        "target": {
          "$ref": "#/definitions/LanguageServerRecipeTarget"
        },
        "version": {
          "type": "string"
        }
      },
      "required": [
        "allowedRedirectOrigins",
        "archiveDigest",
        "contentDigest",
        "downloadBytes",
        "expandedBytes",
        "format",
        "license",
        "recipeDigest",
        "serverId",
        "source",
        "target",
        "version"
      ],
      "type": "object"
    },
    "LanguageServerRecipeArchiveFormat": {
      "oneOf": [
        {
          "additionalProperties": false,
          "properties": {
            "kind": {
              "enum": [
                "tar-gzip"
              ],
              "type": "string"
            }
          },
          "required": [
            "kind"
          ],
          "type": "object"
        },
        {
          "additionalProperties": false,
          "properties": {
            "kind": {
              "enum": [
                "zip"
              ],
              "type": "string"
            }
          },
          "required": [
            "kind"
          ],
          "type": "object"
        },
        {
          "additionalProperties": false,
          "properties": {
            "executable": {
              "type": "boolean"
            },
            "kind": {
              "enum": [
                "gzip"
              ],
              "type": "string"
            },
            "outputPath": {
              "type": "string"
            }
          },
          "required": [
            "executable",
            "kind",
            "outputPath"
          ],
          "type": "object"
        }
      ]
    },
    "LanguageServerRecipeLicense": {
      "additionalProperties": false,
      "properties": {
        "expression": {
          "type": "string"
        },
        "noticeDigest": {
          "type": "string"
        },
        "noticeFile": {
          "type": "string"
        },
        "noticeUrl": {
          "type": "string"
        }
      },
      "required": [
        "expression",
        "noticeDigest",
        "noticeFile",
        "noticeUrl"
      ],
      "type": "object"
    },
    "LanguageServerRecipeTarget": {
      "enum": [
        "aarch64-apple-darwin",
        "x86_64-apple-darwin",
        "aarch64-unknown-linux-gnu",
        "x86_64-unknown-linux-gnu",
        "aarch64-pc-windows-msvc",
        "x86_64-pc-windows-msvc"
      ],
      "type": "string"
    }
  },
  "properties": {
    "recipes": {
      "items": {
        "$ref": "#/definitions/LanguageServerRecipe"
      },
      "maxItems": 64,
      "minItems": 1,
      "type": "array"
    },
    "schemaVersion": {
      "format": "uint32",
      "maximum": 1,
      "minimum": 1,
      "type": "integer"
    }
  },
  "required": [
    "recipes",
    "schemaVersion"
  ],
  "title": "LanguageServerRecipes",
  "type": "object"
} as const;
