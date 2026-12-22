/**
 * The Projects section of the side panel: lists every project, opens one on
 * click, and makes, renames and deletes projects.
 */
import { useState } from "react";
import type { ProjectList, ProjectSummary } from "../../shared/messages";
import { api } from "../api";
import { DeleteIcon, PencilIcon } from "./icons";

interface ProjectsSectionProps {
  projects: ProjectList | null;
  onError: (error: unknown) => void;
}

export function ProjectsSection({ projects, onError }: ProjectsSectionProps) {
  const [renamingId, setRenamingId] = useState<string | null>(null);

  const run = (action: Promise<unknown>) => void action.catch(onError);

  const remove = (project: ProjectSummary) => {
    const sure = window.confirm(
      `Delete project "${project.name}"? Its media files stay in the library while other projects use them.`,
    );
    if (sure) run(api.deleteProject(project.id));
  };

  return (
    <div className="bin" data-testid="projects-section">
      <header className="panel-header">
        <h2>Projects</h2>
        <button className="small" onClick={() => run(api.createProject())}>
          New project
        </button>
      </header>
      <div className="panel-body">
        <ul className="project-list">
          {projects?.projects.map((project) => {
            const open = project.id === projects.activeProjectId;
            return (
              <li
                key={project.id}
                className={open ? "project-item open" : "project-item"}
                aria-current={open ? "true" : undefined}
                data-project-id={project.id}
              >
                {renamingId === project.id ? (
                  <RenameField
                    initial={project.name}
                    onDone={(name) => {
                      setRenamingId(null);
                      if (name !== undefined && name !== project.name) run(api.renameProject(project.id, name));
                    }}
                  />
                ) : (
                  <button
                    className="project-open"
                    title={open ? "Open project" : "Open this project"}
                    onClick={() => !open && run(api.openProject(project.id))}
                    onDoubleClick={() => setRenamingId(project.id)}
                  >
                    {project.name}
                  </button>
                )}
                <span className="item-actions">
                  <button className="icon-button" aria-label={`Rename ${project.name}`} title="Rename" onClick={() => setRenamingId(project.id)}>
                    <PencilIcon />
                  </button>
                  <button className="icon-button" aria-label={`Delete ${project.name}`} title="Delete" onClick={() => remove(project)}>
                    <DeleteIcon />
                  </button>
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

interface RenameFieldProps {
  initial: string;
  /** Called with the new name, or undefined when the rename is cancelled. */
  onDone: (name: string | undefined) => void;
}

/** Text field for a new project name: Enter or leaving the field saves it, Escape cancels. */
function RenameField({ initial, onDone }: RenameFieldProps) {
  const [value, setValue] = useState(initial);
  const [finished, setFinished] = useState(false);
  const finish = (name: string | undefined) => {
    if (finished) return;
    setFinished(true);
    onDone(name?.trim() ? name.trim() : undefined);
  };
  return (
    <input
      className="project-rename"
      aria-label="Project name"
      autoFocus
      value={value}
      maxLength={100}
      onChange={(event) => setValue(event.target.value)}
      onFocus={(event) => event.target.select()}
      onBlur={() => finish(value)}
      onKeyDown={(event) => {
        if (event.key === "Enter") finish(value);
        if (event.key === "Escape") finish(undefined);
      }}
    />
  );
}
