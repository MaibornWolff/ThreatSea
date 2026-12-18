---
number: 4
title: Project Files are schema-versioned and decoupled from the database
date: 2026-10-17
status: accepted
tags:
  - import-export
  - domain-model
links:
  - target: 5
    kind: relatesto
---

# 4. Project Files are schema-versioned and decoupled from the database

Date: 2026-10-17

## Status

Accepted

## Context

Project export used to dump database rows tagged with a `datamodelVersion` integer that tracked the database layout. Every schema change risked breaking old files, and there was nothing an external tool could validate against.

## Decision

We replace the database dump with a Project File shaped by the domain model: no database ids or database timestamps. Coordinates, waypoints, `pinned` and connection names are project content, not editor state, so they are kept. `generator.exportedAt` is the export's own timestamp, set explicitly, and is kept as well. Each file format will be declared by a published JSON Schema whose `$schema` URI carries the Format Version (see Consequences for when).

### Format Versions and upgrades

- Project Files and Catalog Files have separate Format Versions. Both start at 1 and change only when their file format changes.
- Each Project Format Version embeds exactly one Catalog Format Version. A new Catalog Format Version therefore requires a new Project Format Version; a new Project Format Version does not require a new Catalog Format Version.
- Older files are upgraded by a chain of pure steps before validation. The catalog has its own chain; upgrading a Project File also upgrades its embedded catalog to the Catalog Format Version that the target Project Format Version references. The check for a newer version uses the same chain.
- Version errors point at `/$schema` or `/datamodelVersion` and quote the version as text, including an unsupported `datamodelVersion` (`unsupported datamodelVersion "<v>"`).
- A file with both `$schema` and `datamodelVersion` is invalid: it is rejected with `invalidFile` and an issue at `/datamodelVersion` saying `a file cannot have both "$schema" and "datamodelVersion"`.
- All files carrying a `datamodelVersion` are Legacy Exports.
- `generator.version` is omitted when the server was built without an `APP_VERSION`.

### Legacy Export upgrade

- A Legacy Export `COMMUNICATION_INFRASTRUCTURE` point of attack on a connection that is in the upgraded file is kept in `pointsOfAttackOnConnections`, with or without threats (see Points of attack on connections). Any other point of attack on a connection, of another type or on a connection the file lacks or the upgrade drops, is dropped when no threat uses it; one that a threat uses makes the upgrade fail. This includes `COMMUNICATION_INTERFACES` points of attack on a connection that no component lists as an interface; in Prod, none of them has threats.
- A Legacy Export connection whose `from` or `to` endpoint names a communication interface that is not an interface of that endpoint's component is dropped entirely, and so is one whose only communication interface is a connection-level `communicationInterfaceId` that belongs to neither endpoint's component. Like the export, a connection-level id goes to whichever endpoint's component owns it (`from` first, then `to`), unless that endpoint names its own; once an endpoint names its own interface, a connection-level id that belongs to neither component is ignored, as the export ignores it. Legacy Export connections own no points of attack, so nothing else is lost.
- A field of the wrong type is rejected with a pointer into the uploaded file; only a missing field is defaulted, and `null` counts as missing, as 1.x wrote it. This covers `waypoints` that are not a list of numbers, a component `name` that is not text, a `communicationInterfaceId` that is not a string and a `catalogMeasureId` that is not a number, and the fields `doneEditing`, a connection's `pinned` and `name`, a component's `description` and `symbol`, and an interface `icon`. A component type point-of-attack value that is not a known type is rejected as well. `waypoints: null` is rejected, not defaulted: 1.x always wrote a list, and its editor could not save a connection without one. A communication interface id that appears twice in the components' interface lists, or twice among the `COMMUNICATION_INTERFACES` points of attack, is rejected at the second one, because the two records cannot both be kept. A numeric `catalogMeasureId` that names no measure of the file's catalog is an error.
- A 1.x export carries only the catalog threats of the project's own catalog, but a project's threats can use catalog threats of another catalog; in Prod, two projects do. Each missing catalog threat is rebuilt as a catalog entry keyed by its old id, from the threat with the lowest old id that uses it. Its point of attack and attacker match all its threats, because 1.x cannot change them on a threat; its name, description, probability and protection goals may have been changed per threat since, so they are a best guess. The file's catalog then differs from every existing one, so the import creates a catalog `<catalog> (<project>)` and leaves the user's catalogs unchanged. No measure in Prod uses a catalog measure of another catalog, so measures stay strict.
- Measure-impact errors say what is wrong: "has no threat", "threatId must be a number", or `references unknown threat "<n>"`.
- Legacy annotations drop properties that Format Version 1 does not know and drop `fill: null`, `rotation: null`, `fontSize: null` and `bold: null`. Version 1 files stay strict.
- Legacy v3 points of attack with an unreadable asset list (missing, non-array or non-integer entry) are rejected; ids of deleted assets are dropped, and so is a `null` entry, which is a deleted asset id. Other non-integer entries are still rejected.
- The upgrade gives a component whose custom component type no longer exists a synthesized "Deleted component type" entry, the same rule the exporter uses; a deleted type's symbol is normalized by one shared helper for both (`packages/project-format/src/shared-rules.ts`). A symbol that is a rooted path other than a standard icon is dropped, because Format Version 1 accepts only image data URLs for component symbols (the editor's `PUT /system` still accepts and stores rooted paths). `data:image/jpg;` is rewritten to `data:image/jpeg;`.
- A `COMMUNICATION_INTERFACES` point of attack without an interface entry is still rebuilt as an interface, unlike the export (see below): in 1.x data this shape is real, in stored 2.x data it is corrupt.
- No upgrade step that runs on a file clones it: the pipeline copies the document once before the first Project or Catalog Format upgrade step, and a document that runs none is not copied. The Legacy Export upgrade is not such a step: it builds a new document without writing to the uploaded one, so a Legacy Export is not copied either. The upgraded document may share values, such as waypoint lists, with the uploaded one. An unexpected exception in an upgrade step is a server error (500), not a file issue.
- Communication interface names: the first non-empty of connection-point name, point-of-attack name and communication-interface name wins, in both export and upgrade.
- Connection names are kept because users can rename connections; a missing name falls back to the English default.

### Size of the stored system

- An icon (a component type's or a component's symbol) may have up to 200,000 characters. The frontend caps uploads at 100 kB, about 137,000 characters, but icons stored before 1.3 are larger; the longest in Prod has 186,038. The API validates the same limit, so an imported project can still be saved in the editor.
- Every import (Format Version 1 and Legacy Exports) rebuilds the stored system and checks it against the editor's save limit (`SYSTEM_SAVE_LIMIT_BYTES`, 10 MB, the limit of `PUT /system`). A larger one is rejected with `invalidFile` and the issue `the system is too large to be stored: the limit is 10 MB` at `/components`. Storing standard icons by reference would shrink it, but needs a database migration and is left for later.
- The bound counts the stored system only, not the preview image the editor sends with each save. A project close to the limit, imported or made in the editor, can therefore fail its first save with an image.

### Integrity

- Integrity rejects a second point of attack of the same type on one component and a green line of tolerance above the red one, because the editor cannot handle these.
- Integrity rejects a connection from a component to itself and a `waypoints` list with an odd number of values (waypoints are flat `x, y` pairs). The 2.x editor creates neither; the rules apply to upgraded Legacy Exports as well.
- Deliberately not checked, and accepted for good in Format Version 1: a point of attack whose type the component's type does not list, because points of attack are switched on per component and the type's list is only the default for new components; and any number as a component position, because the 5-pixel grid is an editor convenience.
- `scheduledAt` and `generator.exportedAt` carry both a `format` and a pattern for their shape. A validator without format assertion therefore still accepts an impossible day such as `2026-02-30`; ThreatSea asserts the format.
- A component type lists each point-of-attack type at most once, lists at least one, and never lists `COMMUNICATION_INTERFACES`. The format and the API enforce this. Stored rows that break it still export: the exporter drops the offending entries from the list (falling back to `PROCESSING_INFRASTRUCTURE` if none is left).

### Points of attack on connections

- Systems made before 1.0 kept `COMMUNICATION_INFRASTRUCTURE` points of attack on connections, and 1.6.4 and 2.x still store, show and route them; neither editor creates new ones. In Prod, 50 projects keep 594 threats on 72 of them. Refusing them would strand these projects, so Format Version 1 carries them in the optional top-level array `pointsOfAttackOnConnections` (`id`, `connection`, `assets`; the type is implied). It is left out when empty, so files without them are unchanged.
- A separate array rather than a union in `pointsOfAttack` keeps the schema strict and its error messages precise, and lets a later Format Version drop the array with an upgrade step once threats can be moved to components.
- Integrity checks them like other points of attack: unique system id, an existing connection, known assets listed once. Generic threats may reference them.
- The editor warns when a project has one: the structure is outdated and will be removed in a future version.

### Export of stored data

- The export writes a stored `COMMUNICATION_INFRASTRUCTURE` point of attack on an existing connection to `pointsOfAttackOnConnections`. It drops any other point of attack on a connection without threats, together with its empty generic threats; one with threats fails the export with a 422.
- A stored `COMMUNICATION_INTERFACES` point of attack without an interface entry is left out, together with its generic threats, when no threat uses it; one with threats fails the export with a 422, like another point of attack on a connection. Unlike the Legacy Export upgrade, the export does not rebuild the interface, because in stored 2.x data this shape is corrupt.
- Stored annotations are cleaned like Legacy Export annotations: unknown properties, `fill: null`, `rotation: null`, `fontSize: null` and `bold: null` are dropped. An annotation of an unknown type still fails with a 422.
- A component or component-type symbol that is neither a data URL nor a standard icon is omitted; a stored standard icon path exports as the standard data URL. A deleted component type's symbol is normalized by the same helper as in the upgrade.
- Creating a measure answers 400 `catalogMeasureId is not a measure of the project's catalog` when its `catalogMeasureId` is not a measure of the project's catalog; updating is unchanged, because `UpdateMeasureRequest` has no `catalogMeasureId` and an editor edits a measure without any catalog role. The export appends a measure from another catalog (see Consequences) only when the exporting user is a member of that catalog, with any role; otherwise the measure is exported with `catalogMeasure: null`.

### Catalog on import

- A Legacy Export with `catalog: null` is parsed only if it is otherwise valid; then the parse result has the reason `catalogRequired`. The frontend asks the user to choose one of their catalogs from a dropdown showing name and language, and sends the same file again to `POST /api/import?catalogId=<id>`. A user without catalogs is told to create one first. The chosen catalog supplies the name and language; the file's catalog threats and measures stay. A `catalogId` the user cannot access answers 404. Cancelling imports nothing.
- Import reuses any catalog the user can access that has the file's language and identical threats and measures, whatever its name. Catalogs are pre-filtered by threat and measure counts before their entries load. Among several content-identical catalogs the import prefers the one with the file's catalog name, then the catalog chosen with `?catalogId=`, then the lowest id. A catalog with neither threats nor measures is never reused automatically; it is reused only when it is the chosen catalog. Concurrent imports can still create duplicate catalogs.
- `catalogId` must consist of digits only (`/^[1-9][0-9]*$/`). The `catalogRequired` answer is logged at info level. Catalog threat and measure names must not be empty.
- When an import has to create a catalog and the user already has one with the same name and language but other content, the new catalog is named `<catalog name> (<project name>)`. The project part is cut to 40 characters, ending in "…", and the catalog part is cut so the whole name has at most 255 characters. Otherwise the catalog keeps the name from the file. This applies to Format Version 1 and Legacy Exports.
- A round trip can still change the catalog name. Twin catalogs with other names keep their own name, because the file's catalog name wins among identical ones. A project whose catalog was changed after creation is exported with the threats and measures it refers to, so it re-imports as `<catalog> (<project>)` the first time and keeps that name afterwards.

### Validation reporting

- Validation collects at most 50 issues in every stage, so memory stays bounded. The schema stage reports at most 8 issues (`MAX_SCHEMA_ISSUES`); TypeBox gets twice that budget because it reports an unknown property twice. A failure that was cut off carries `hasMoreIssues`; in the schema stage it is set only when an issue was cut or TypeBox reached its budget.
- A failed literal union says `must be one of ...` and lists the allowed values (at most 10).
- An annotation that matches no union branch gives one message at the annotation's pointer.
- Every pointer segment in a reported issue is cut to 64 characters ending in "…". A cut never splits a surrogate pair or a `~0`/`~1` escape.
- Nesting deeper than 64 levels is rejected with a pointer before the upgrade. Lone UTF-16 surrogates are rejected with a pointer in the integrity stage. A file that already fails the schema and has more than 100,000 values gets a single size-guard issue instead of TypeBox's error list. One depth-first walker does all three checks, so its memory grows with the nesting depth, not with the file size.
- The logged database cause of every request error is cut to 64 characters, and so is the logged message of a database error (a pg `DatabaseError`, a Drizzle query error or a wrapper whose cause is a `DatabaseError`).

### Reference counters

- Reference counters stop at the database maximum. Creating an entry whose counter is exhausted answers 409 "This project has no <kind> references left" instead of `400 "Invalid value"`. The kinds are asset, generic threat, threat, measure and component.

### Limits

- 50 issues collected per stage (`MAX_REPORTED_ISSUES`)
- 8 issues reported by the schema stage (`MAX_SCHEMA_ISSUES`)
- 20 issues in the import response
- 18 errors per TypeBox check: twice the schema stage's budget, because an unknown property is reported twice, plus two to see whether one more issue exists
- 32 characters for every key (`MAX_KEY_LENGTH`)
- 10 MB for the system rebuilt by an import (`SYSTEM_SAVE_LIMIT_BYTES`)
- 64 characters for a quoted value, a pointer segment, a logged database cause and the logged message of a database error
- 64 levels of nesting
- 100,000 values per document checked by TypeBox's error list

## Consequences

- Only Legacy Export v3 (written by every 1.x release) is upgraded, directly to Format Version 1. `datamodelVersion` 4 existed only in 2.0.0 alphas and is deliberately unsupported, so the new format must ship before 2.0.0 stable.
- Changing a database table no longer requires a new Format Version; changing what a Project File or Catalog File means does.
- A file with a Format Version newer than the running ThreatSea is rejected rather than partially imported.
- Changing a project's catalog stays allowed. The export then appends the catalog threats and measures that surviving generic threats and measures reference but the current catalog does not contain (measures only from catalogs the exporting user is a member of). They come after the current catalog's own entries, ordered by row id, and the keys continue the numbering.
- Catalog keys (`CAT-T-n`, `CAT-M-n`) follow the catalog's row order. When an import reuses a content-identical catalog with another row order, a second export can number them differently; the content is the same.
- Stored projects in a state the integrity rules reject (see above) cannot be exported; they fail with a dedicated 422 error.
- The import response returns up to 20 validation issues with JSON Pointers, plus `hasMoreIssues`; the UI ends the list with a "more errors" line. Pointers of the upgrade stage refer to the uploaded Legacy Export. Pointers of later stages refer to the upgraded document, whose `upgradedFrom` is then set. The size guard still hides other errors. The error log never contains query parameters.
- Publishing the schemas is deferred until the final host is decided; `threatsea.invalid` stays until then.
