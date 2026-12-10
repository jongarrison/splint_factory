# Design Input Browser

Give admins a read-only way to see the range of real production inputs and select representative object IDs for generator comparisons. Start with InfinityExtend, but use the same browser for any design.

## Access and navigation

Add a compact **Dev Tools** disclosure next to the heading on [System Status](../src/app/admin/page.tsx), with **Design Input Browser** as its first entry. Keep it visible to all existing admins, even if the status data fails to load. Do not add it to the main navigation or introduce a developer role. Enforce the existing admin authorization on both the page and its data access, including direct links.

## Table and filters

- Select one design type at the top, defaulting to Infinity Extend. Show one row per non-debug `objectId`, with the ID pinned on the left and one column per top-level scalar input. Use the design definition for field order and show raw JSON keys in column and histogram headings. Append historical scalar keys in a stable order. Distinguish missing values from zero. Input sorting is out of scope.
- Add four separately filterable outcome columns: **Generation failure**, **Print failure**, **Design rejection**, and **Print rejection**. Generation failures come from the current job result and retained failure audit events. Print outcomes use explicit failure and rejection classifications across all attempts for an object ID. None recorded does not mean an issue never occurred, and an outcome can predate the current inputs after a refit.
- Keep a wide table usable on phones with horizontal scrolling and the pinned ID. Return only object IDs, design inputs, and outcome summaries; omit patient or customer details and free-text notes.

## Range exploration and selection

- Show a compact histogram and median for each scalar numeric input. Clicking a bin filters that parameter; filters across columns combine. Keep histograms based on all matching records for the selected design and outcome filters, before numeric range filters or pagination. Show the filtered row count and a way to clear filters.
- Show structured inputs in one column as flattened `path: value` lines, with stable object key order and original array order. Exclude free-text values and unknown nested object fields. Series are excluded from scalar distributions; member-count filtering is out of scope.
- Keep row selections when filters or pages change. Show the selected count and provide **Copy selected IDs** as a newline-separated list for the local comparison workflow. The browser does not launch generation or printing.

## First pass

Ship the generic table, outcome filters, numeric distributions, and ID shortlist. Defer automatic sampling and design-specific derived metrics until the browser shows which comparisons are still difficult to find.