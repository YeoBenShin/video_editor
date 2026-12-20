/** Live preview of the project with the Remotion Player. */
import { Player, type PlayerRef } from "@remotion/player";
import { useEffect, useMemo } from "react";
import { sceneComponents } from "../../../scenes/index";
import { ProjectVideo, type ProjectVideoProps } from "../../remotion/ProjectVideo";
import { projectDurationInFrames, type Project } from "../../shared/project";

interface PreviewProps {
  project: Project;
  playerRef: React.RefObject<PlayerRef | null>;
  onTimeChange: (seconds: number) => void;
}

export function Preview({ project, playerRef, onTimeChange }: PreviewProps) {
  const inputProps = useMemo<ProjectVideoProps>(
    () => ({ project, mediaBaseUrl: "/media/", scenes: sceneComponents }),
    [project],
  );

  useEffect(() => {
    const player = playerRef.current;
    if (!player) return;
    const onFrame = (event: { detail: { frame: number } }) => onTimeChange(event.detail.frame / project.fps);
    player.addEventListener("frameupdate", onFrame);
    player.addEventListener("seeked", onFrame);
    return () => {
      player.removeEventListener("frameupdate", onFrame);
      player.removeEventListener("seeked", onFrame);
    };
  }, [playerRef, project.fps, onTimeChange]);

  return (
    <div className="preview">
      <Player
        ref={playerRef}
        component={ProjectVideo}
        inputProps={inputProps}
        durationInFrames={Math.max(2, projectDurationInFrames(project))}
        fps={project.fps}
        compositionWidth={project.width}
        compositionHeight={project.height}
        style={{ width: "100%", height: "100%" }}
        controls
        clickToPlay={false}
        acknowledgeRemotionLicense
      />
    </div>
  );
}
