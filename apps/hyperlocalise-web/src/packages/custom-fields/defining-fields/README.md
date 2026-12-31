# Defining fields

The workspace's own fields for jobs and projects: what they are, and where people set them up.

- `custom-field.ts`: the types, and small questions about a field or a value
- `field-type.tsx`: the name and icon of each type, and `FieldOptionDot`, the color of a choice
- `custom-fields-page-view.tsx`: `CustomFieldsPageView`, the settings page
- `use-field-dialogs.tsx`: `useFieldDialogs`, both dialogs below with their state, and `CustomFieldActions`, what they ask the app to do
- `field-dialog.tsx`: `FieldDialog`, makes or changes a field
- `delete-field-dialog.tsx`: `DeleteFieldDialog`, asks before a field goes

A choice keeps its ID when it is renamed, so jobs and projects keep their values.

The package doesn't load or save. `useCustomFields` in the app does. To show or fill in values, use `filling-in-fields`, and for a list with a column for each field `listing-by-fields`.
