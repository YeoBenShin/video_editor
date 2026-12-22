/** The icon rail at the far left: picks the side panel section (Projects, Media, Scenes, AI Assistant); opens keyboard shortcuts. */
import type { ReactNode } from "react";
import type { Bindings } from "../keybindings";
import type { SectionId } from "../layout";
import { withShortcut } from "../useKeybindings";
import { AssistantIcon, KeyboardIcon, MediaIcon, ProjectsIcon, ScenesIcon } from "./icons";

export const SECTION_INFO: Record<SectionId, { title: string; commandId: string; icon: () => ReactNode }> = {
  projects: { title: "Projects", commandId: "view.showProjects", icon: ProjectsIcon },
  media: { title: "Media", commandId: "view.showMedia", icon: MediaIcon },
  scenes: { title: "Scenes", commandId: "view.showScenes", icon: ScenesIcon },
  assistant: { title: "AI Assistant", commandId: "view.showAssistant", icon: AssistantIcon },
};

interface ActivityRailProps {
  activeSection: SectionId;
  sidebarOpen: boolean;
  bindings: Bindings;
  onSectionClick: (section: SectionId) => void;
  onOpenShortcuts: () => void;
}

export function ActivityRail({ activeSection, sidebarOpen, bindings, onSectionClick, onOpenShortcuts }: ActivityRailProps) {
  return (
    <nav className="activity-rail" aria-label="Sections">
      {(Object.keys(SECTION_INFO) as SectionId[]).map((section) => {
        const { title, commandId, icon: SectionIcon } = SECTION_INFO[section];
        const active = sidebarOpen && activeSection === section;
        return (
          <button
            key={section}
            className={active ? "rail-button active" : "rail-button"}
            aria-label={title}
            aria-pressed={active}
            data-section={section}
            title={withShortcut(title, bindings, commandId)}
            onClick={() => onSectionClick(section)}
          >
            <SectionIcon />
          </button>
        );
      })}
      <span className="rail-spacer" />
      <button
        className="rail-button"
        aria-label="Keyboard shortcuts"
        title={withShortcut("Keyboard shortcuts", bindings, "view.keyboardShortcuts")}
        onClick={onOpenShortcuts}
      >
        <KeyboardIcon />
      </button>
    </nav>
  );
}
