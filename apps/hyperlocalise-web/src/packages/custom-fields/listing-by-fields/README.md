# Listing by fields

A list of jobs or projects with a column for each of the workspace's own fields, which people fill in down the list, sort and group. They can also move, resize and hide its columns, as in every list.

- `field-table.tsx`: `FieldTable`, the list. The page gives it the rows and the columns that are not fields
- `field-table-columns.tsx`: `FieldTableColumn`, a column that is not a field. The page gives the same ones to the table and to its menus
- `field-table-menus.tsx`: `FieldTableMenus`, the Group and Columns menus and the Add field button above it
- `field-selection-action.tsx`: `FieldSelectionAction`, sets a field on all selected rows, in a `SelectionBar`
- `field-filters.tsx`: `fieldFilterCategories`, the fields as filters of a `ViewToolbarFilterMenu`
- `field-list.ts`: sorts, groups, searches and filters rows by their values
- `field-table-view.ts`: what the list is sorted and grouped by. `table`, from `useTableLayout`, has the columns and the row size

The package doesn't load or save. Jobs are filtered and sorted by the server, because the list holds only a part of them. Projects are all there, so `field-list.ts` does it.
