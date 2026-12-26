package main

import (
	"errors"
	"net/http"

	"github.com/hyperlocalise/hyperlocalise/internal/customfield"
	"github.com/jackc/pgx/v5"
)

// The fields a workspace defines for its projects and jobs. Every member reads them, to show and
// fill in values, and managers set them up. The public API serves the same fields
// (apps/public-api/custom-fields-handlers.go). Values are set in project-custom-fields.go.
const (
	customFieldReadCapability  = "workspace:read"
	customFieldWriteCapability = "workspace:update"
	customFieldInvalidPayload  = "invalid_custom_field_payload"
)

func (api *settingsAPI) registerCustomFields(route func(string, string, settingsHandler)) {
	path := orgRoutePrefix + "/custom-fields"
	route("GET "+path, customFieldReadCapability, api.listCustomFields)
	route("POST "+path, customFieldWriteCapability, api.createCustomField)
	route("PUT "+path+"/order", customFieldWriteCapability, api.orderCustomFields)
	route("PATCH "+path+"/{fieldId}", customFieldWriteCapability, api.updateCustomField)
	route("DELETE "+path+"/{fieldId}", customFieldWriteCapability, api.deleteCustomField)
	route("POST "+path+"/{fieldId}/options", customFieldWriteCapability, api.addCustomFieldOption)
	route("GET "+path+"/{fieldId}/usage", customFieldReadCapability, api.customFieldUsage)
}

func settingsCustomFieldError(err error) error {
	status, code, message, field := customFieldFailure(err)
	if code == "" {
		return err
	}
	if field != "" {
		return settingsFailureDetails(status, code, message, map[string]string{"field": field})
	}
	return settingsFailure(status, code, message)
}

// customFieldFailure is how a refused custom field request is answered, or no code for any other
// error. field names what was wrong in the request, when one thing was.
func customFieldFailure(err error) (status int, code, message, field string) {
	var validation customfield.ValidationError
	switch {
	case errors.As(err, &validation):
		return http.StatusBadRequest, customFieldInvalidPayload, validation.Error(), validation.Field
	case errors.Is(err, customfield.ErrNotFound):
		return http.StatusNotFound, "custom_field_not_found", "Custom field not found", ""
	case errors.Is(err, customfield.ErrLimitReached):
		return http.StatusConflict, "custom_field_limit_reached", "The workspace has reached its custom field limit", ""
	case errors.Is(err, customfield.ErrKeyTaken):
		return http.StatusConflict, "custom_field_key_taken", "A custom field with this key already exists", ""
	}
	return 0, "", "", ""
}

type customFieldEnvelope struct {
	CustomField customfield.Field `json:"customField"`
}

type customFieldList struct {
	CustomFields []customfield.Field `json:"customFields"`
}

func (api *settingsAPI) listCustomFields(r *http.Request, actor organizationActor) (any, int, error) {
	fields, err := customfield.List(r.Context(), api.pool, actor.OrganizationID)
	if err != nil {
		return nil, 0, err
	}
	return customFieldList{fields}, http.StatusOK, nil
}

// inCustomFieldTx runs fn in a transaction, and names a refused request.
func (api *settingsAPI) inCustomFieldTx(r *http.Request, fn func(pgx.Tx) error) error {
	return settingsCustomFieldError(pgx.BeginFunc(r.Context(), api.pool, fn))
}

func (api *settingsAPI) createCustomField(r *http.Request, actor organizationActor) (any, int, error) {
	var body customfield.CreateInput
	if err := decodeSettingsBody(r, &body, customFieldInvalidPayload); err != nil {
		return nil, 0, err
	}
	var field customfield.Field
	err := api.inCustomFieldTx(r, func(tx pgx.Tx) error {
		var err error
		field, err = customfield.CreateNamed(r.Context(), tx, actor.OrganizationID, actor.UserID, body)
		return err
	})
	if err != nil {
		return nil, 0, err
	}
	return customFieldEnvelope{field}, http.StatusCreated, nil
}

func (api *settingsAPI) updateCustomField(r *http.Request, actor organizationActor) (any, int, error) {
	var body customfield.UpdateInput
	if err := decodeSettingsBody(r, &body, customFieldInvalidPayload); err != nil {
		return nil, 0, err
	}
	if body.Empty() {
		return nil, 0, settingsBadRequest(customFieldInvalidPayload, "Provide name, description, options, usedOn or required")
	}
	var field customfield.Field
	err := api.inCustomFieldTx(r, func(tx pgx.Tx) error {
		var err error
		field, err = customfield.Update(r.Context(), tx, actor.OrganizationID, actor.UserID, r.PathValue("fieldId"), body)
		return err
	})
	if err != nil {
		return nil, 0, err
	}
	return customFieldEnvelope{field}, http.StatusOK, nil
}

func (api *settingsAPI) deleteCustomField(r *http.Request, actor organizationActor) (any, int, error) {
	if err := customfield.Delete(r.Context(), api.pool, actor.OrganizationID, r.PathValue("fieldId")); err != nil {
		return nil, 0, settingsCustomFieldError(err)
	}
	return nil, http.StatusNoContent, nil
}

func (api *settingsAPI) addCustomFieldOption(r *http.Request, actor organizationActor) (any, int, error) {
	var body struct {
		Value string `json:"value"`
	}
	if err := decodeSettingsBody(r, &body, customFieldInvalidPayload); err != nil {
		return nil, 0, err
	}
	var option customfield.Option
	err := api.inCustomFieldTx(r, func(tx pgx.Tx) error {
		var err error
		option, err = customfield.AddOption(r.Context(), tx, actor.OrganizationID, r.PathValue("fieldId"), body.Value)
		return err
	})
	if err != nil {
		return nil, 0, err
	}
	return map[string]customfield.Option{"option": option}, http.StatusCreated, nil
}

func (api *settingsAPI) orderCustomFields(r *http.Request, actor organizationActor) (any, int, error) {
	var body struct {
		FieldIDs []string `json:"fieldIds"`
	}
	if err := decodeSettingsBody(r, &body, customFieldInvalidPayload); err != nil {
		return nil, 0, err
	}
	if err := api.inCustomFieldTx(r, func(tx pgx.Tx) error {
		return customfield.Reorder(r.Context(), tx, actor.OrganizationID, body.FieldIDs)
	}); err != nil {
		return nil, 0, err
	}
	return api.listCustomFields(r, actor)
}

// customFieldUsage counts the projects and jobs that hold a value, for the question before a
// field is deleted.
func (api *settingsAPI) customFieldUsage(r *http.Request, actor organizationActor) (any, int, error) {
	usage, err := customfield.CountUsage(r.Context(), api.pool, actor.OrganizationID, r.PathValue("fieldId"))
	if err != nil {
		return nil, 0, settingsCustomFieldError(err)
	}
	return map[string]customfield.Usage{"usage": usage}, http.StatusOK, nil
}
