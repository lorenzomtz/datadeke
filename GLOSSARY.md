# DataDeke

DataDeke is an independent hockey analytics workspace for exploring public expected-goals models across all 32 NHL teams.

## Language

**Page**:
A top-level view in DataDeke: Overview, Shot Lab, Players, Standings, or Model Hub.
_Avoid_: Screen, tab

**Page catalog**:
The complete set of DataDeke **pages**, each with its name, route, and optional description.
_Avoid_: Route table, page list

**Page metadata**:
The resolved document metadata for one **page**: its key, name, full title, and description. The title follows the `{Page} · DataDeke` convention, and a missing page description falls back to the **site metadata** description.
_Avoid_: Page tags, meta config

**Route**:
The canonical hash path that identifies a **page**, in the form `#/{path}`. Unknown routes resolve to Overview and normalize to its canonical **route**.
_Avoid_: URL, screen path

**Site metadata**:
Site-wide facts used in document metadata and product identity, including the site name, tagline, default description, and social image defaults.
_Avoid_: Brand metadata, meta object
