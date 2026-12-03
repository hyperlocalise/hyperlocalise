import {
  Container,
  Dropdown,
  IconButton,
  IconRefresh16,
  Muted,
  Text,
  VerticalSpace,
} from "@create-figma-plugin/ui";

import { FormField } from "../form-field";
import { FieldSkeleton } from "../loading-skeleton";
import { changeProject, reloadProjects } from "../store/connect-actions";
import { useStore } from "../store/store-context";
import { TextButton } from "../text-button";
import { TooltipWrap } from "../tooltip-wrap";
import { AccountActions } from "./account-actions";
import { Notice } from "./notice";

export function ProjectScreen() {
  const store = useStore();
  const binding = store.busy.value === "bind";
  const reloading = store.projectsReloading.value;
  const projects = store.projects.value;
  const projectId = store.settings.value.projectId;
  const options = projects.map((project) => ({ value: project.id, text: project.name }));
  const value = options.some((option) => option.value === projectId) ? projectId : null;

  return (
    <div className="body projectScreenTop">
      <Container space="small">
        <FormField label="Project">
          <div className="pageFieldRow">
            <div className="pageFieldSelect">
              {reloading ? (
                <FieldSkeleton />
              ) : (
                <Dropdown
                  value={value}
                  options={options}
                  placeholder={binding ? "Connecting…" : "Select a project"}
                  disabled={binding || projects.length === 0}
                  onValueChange={(next: string) => void changeProject(store, next)}
                />
              )}
            </div>
            <TooltipWrap label="Reload projects">
              <IconButton
                aria-label="Reload projects"
                disabled={binding || reloading}
                onClick={() => void reloadProjects(store)}
              >
                <IconRefresh16 />
              </IconButton>
            </TooltipWrap>
          </div>
        </FormField>
        {!reloading && projects.length === 0 ? (
          <div className="fieldDescription">
            <Text>
              <Muted>No projects yet. Create one in Hyperlocalise, then reload.</Muted>
            </Text>
            <VerticalSpace space="extraSmall" />
            <TextButton onClick={() => store.openExternal(store.settings.value.appUrl)}>
              Open Hyperlocalise
            </TextButton>
          </div>
        ) : null}
        <VerticalSpace space="small" />
        <AccountActions />
        <VerticalSpace space="small" />
        <Notice />
        <VerticalSpace space="small" />
      </Container>
    </div>
  );
}
