# Spec: many projects and a shared media library

Source: user request (2026-12-22).

> In the left rail, create the feature that allows me to toggle between different projects. This means that the memory system also has to change to support multiple projects. There is a global storage system for videos that the users can upload and then each project will update their utilisation of each video. Each video will have a counter of the number of projects that are using that video. If the counter is 0, the video is automatically deleted from the storage system. This allows multiple projects to use the same video without creating duplicates of it.

## 1. Projects in the left rail

- A **Projects** section in the activity rail (top icon) lists every project by name. The open project is marked.
- Click a project to open it. The preview, timeline, inspector and media section show that project.
- **New project** makes an empty project and opens it.
- **Rename** and **Delete** each project. Delete asks for confirmation. Deleting the open project opens another one. Deleting the last project leaves one new empty project.
- Shortcut: `Alt+4` shows the Projects section.
- The toolbar shows the open project's name.

## 2. One open project for everyone

- The server has one *open* project. Every browser and every agent sees and edits it, as before. Opening another project switches all of them.
- Each project keeps its own undo / redo history while the server runs, also after switching away and back.
- Agents: `list_projects` reads the projects and which one is open. `open_project` opens one (the user's editor switches too). `get_project` includes the project name.

## 3. Global media library with a use counter

- Uploaded files go into one media library (`data/media`, listed in `data/library.json`), not into a project. An upload is added to the open project at once.
- The media section shows the open project's media and, under **Library**, the other library files. Each library file shows how many projects use it. **Add to project** adds it to the open project without copying the file.
- A project uses a file while its media list, or its undo / redo history, holds the file. So undo after "remove from project" still works.
- Each file's counter is the number of projects that use it. When a counter goes to 0, the server deletes the file, its library entry and its cached transcript.
- **Remove from project** (media section) removes a file from the open project. It fails while clips use the file.
- Agents: `list_media_library` and `add_media_from_library` (by media id).

## 4. Migration

- An existing `data/project.json` becomes the first project, with its media in the library. Nothing is lost.

## Out of scope

- Different open projects per browser tab.
- Chat history per project (the chat stays one conversation).
