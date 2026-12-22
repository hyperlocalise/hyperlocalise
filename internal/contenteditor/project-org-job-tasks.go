package contenteditor

import "github.com/google/uuid"

// TaskStepSQL is the step of a task for people (aliased j) once a person holds it: edit,
// proofread or translate, or null for any other job. The web app's taskStepOfJob.
const TaskStepSQL = `case
            when j.kind = 'proofread' then case
                when coalesce(j.input_payload->'metadata'->>'workflowTaskStep', '') = 'edit' then 'edit'
                else 'proofread' end
            when j.kind = 'translation'
                and coalesce(j.input_payload->'metadata'->>'workflowTaskStep', '') = 'translate' then 'translate'
            end`

func IsUUID36(value string) bool {
	if len(value) != 36 {
		return false
	}
	_, err := uuid.Parse(value)
	return err == nil
}

func TaskStepExtra(taskStep *string) map[string]any {
	if taskStep == nil || *taskStep == "" {
		return nil
	}
	return map[string]any{"taskStep": *taskStep}
}
