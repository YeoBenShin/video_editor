/** Remotion root for rendering: one composition, sized and timed from the project. */
import { Composition } from "remotion";
import { sceneComponents } from "../../scenes/index";
import { createEmptyProject, projectDurationInFrames } from "../shared/project";
import { ProjectVideo, type ProjectRenderProps } from "./ProjectVideo";

export const COMPOSITION_ID = "Project";

/** Scene components come from the bundle; the rest comes from the input props. */
const RenderedProject: React.FC<ProjectRenderProps> = (props) => <ProjectVideo {...props} scenes={sceneComponents} />;

export const Root: React.FC = () => (
  <Composition
    id={COMPOSITION_ID}
    component={RenderedProject}
    defaultProps={{ project: createEmptyProject("empty"), mediaBaseUrl: "/media/" } satisfies ProjectRenderProps}
    calculateMetadata={({ props }) => ({
      fps: props.project.fps,
      width: props.project.width,
      height: props.project.height,
      durationInFrames: projectDurationInFrames(props.project),
    })}
  />
);

