---
number: 5
title: Project and Catalog File schemas are authored in TypeBox
date: 2026-12-08
status: accepted
tags:
  - import-export
links:
  - target: 4
    kind: relatesto
---

# 5. Project and Catalog File schemas are authored in TypeBox

Date: 2026-12-08

## Status

Accepted

## Context

ADR 0004 declares that each file format will be described by a JSON Schema, which becomes the contract for Project Files and Catalog Files once it is published. External tools will validate files against the checked-in JSON Schema, while ThreatSea validates them at runtime. If the two are separate artifacts, they can drift. The Project schema also embeds the Catalog schema by `$ref` to the Catalog schema's `$id`, and import errors must be located by JSON Pointer.

The backend validates route bodies with class-validator decorators. Those are validation code, not a publishable schema, so they cannot serve as the contract.

We compared Zod 4 and TypeBox. Zod is more ergonomic and more widely known, but its JSON Schema is emitted from a separate runtime model: transforms and refinements must be avoided, a Zod upgrade can change the emitted output, and cross-file `$ref` needs extra configuration. A TypeBox schema is itself a JSON Schema document.

## Decision

Project File and Catalog File schemas are authored in TypeBox in a shared workspace package. The same schema objects are used for runtime validation (TypeBox's built-in compiler) and are written out as the checked-in JSON Schema files. Publishing them is deferred (ADR 0004).

- Schemas describe shape only. Rules JSON Schema cannot express (keys resolve, keys are unique) live in a separate integrity check.
- A CI test validates the files under `packages/project-format/tests/fixtures/v1/` against the written-out JSON Schema with Ajv, so third-party validators and ThreatSea agree.
- Route DTOs stay on class-validator; this decision covers only file formats.

## Consequences

- The checked-in schema cannot drift from runtime validation: they are the same document.
- Validation errors carry JSON Pointers natively.
- Cross-file `$ref` between the Project and Catalog schemas uses plain `$id`s.
- Contributors meet two validation styles in the backend: class-validator for routes, TypeBox for files.
- TypeBox is more verbose than Zod and has a smaller community; its recent repackaging (`@sinclair/typebox` to `typebox`) means some API churn.
