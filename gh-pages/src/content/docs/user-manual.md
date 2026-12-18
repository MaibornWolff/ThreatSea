---
title: User Manual
---

## Introduction

ThreatSea is a tool for threat modeling, tailored to support the MaibornWolff specific 4x6 methodology. It supports the user in modeling systems, collecting assets and evaluating impact values, assigning the assets to system components respectively their attack points, generating threat lists from the 4x6 catalogue, evaluating those threats for their occurrence probability, generating a risk matrix with adjustable line of tolerance. Measures can be edited and assigned to reduce risks. A report can be generated and downloaded to reflect all the above actions. Additionally, users can manage the threat and measure catalogues.

This manual describes the usage of ThreatSea. It does not explain the underlying 4x6 methodology in all depths. For the latter please refer to the respective documentation.

## 4x6 Methodology

| -                            | Unauthorised Parties            | System Users                      | Application Users           | Administrators                  |
| ---------------------------- | ------------------------------- | --------------------------------- | --------------------------- | ------------------------------- |
| Processing Infrastructure    | Physical attack on processing   | Internal breach during processing | -                           | Privilege abuse on processing   |
| Data Storage Infrastructure  | Physical data storage access    | Internal breach on data storage   | -                           | Privilege abuse on data storage |
| Communication Infrastructure | Physical attack on transmission | Internal breach on transmission   | -                           | Privilege abuse on transmission |
| Communication Interfaces     | Physical interface attack       | Breach via interface access       | Detrimental interface usage | -                               |
| User Interface               | Physical UI access              | -                                 | Detrimental UI usage        | -                               |
| User Behaviour               | Deception                       | -                                 | -                           | -                               |

### Attackers

- Unauthorised Parties
  - entities with no tie to and especially no authorisation on the system under consideration
- System Users
  - Users being authorised to share use of resources with the application under consideration but not having authorisation on the application itself
- Application Users
  - Users being authorised to work with the application under consideration
- (Technical) Administrators
  - Users with elevated privileges who manage the infrastructure used by the application

### Points Of Attack

- User Interface
  - the places and programms, where and by which users interact with the system, usually via screen and input device, e.g. a browser on a PC
- Processing Infrastructure
  - places of program execution - in principle everything which has a processor and its programming is not absolutely fixed, e.g. including database servers, where queries are processed
- Data Storage Infrastructure
  - places where data is stored durably - hard disks, non-volatile semiconductor memory, ...
- Communication Infrastructure
  - physical transport of data via cable or wireless
- Communication Interfaces
  - the connection to the means of communication on all OSI layers: network interfaces, wireless antenna, TCP Ports, APIs, ...
- User Behaviour
  - the behaviour of an user (human)

The matrix is initially independent of specific attack techniques or attack targets. In the course of a threat analysis, this abstracted matrix is applied to a specific system architecture that was abstracted according to the above specification. From this, concrete attack scenarios are immediately developed in a manageable but nevertheless complete view.

## Login

In a productive setup, ThreatSea needs to be connected to a user management system like e.g. Entra ID. When a user visits the main landing page of ThreatSea, at first, they need to authenticate against the chosen type of user management system. Depending on the setup, different authorization levels can exist. In the default setup, ThreatSea can distinguish between non-privileged and privileged users. Privileged users are allowed to create new projects and catalogs, whereas non-privileged users are not. For existing projects, all users can only access projects and catalogues to which they have been added by the project or catalog owners.

This user guide describes all user actions, privileged and non-privileged. Please make sure that you have proper access rights granted.

## Projects view

After logging in, a user can see an overview of all projects to which they have access to. Via the toggle on the right side of the header bar, they can switch between the projects view and the catalogs view. To the right of it they can also change the language setting for the UI. When clicking on their user icon in the top-right, users can choose to manually log out of ThreatSea.

By clicking on the ThreatSea logo on the left side of the header bar, users can return to this project view from wherever in ThreatSea in one click.

![Projects Page View](../../assets/image-2024-7-30_13-9-48.png "Projects Page View")

Projects can be sorted by their name or their creation date. Via the search field, a user can search for a specific project name or part thereof.

![Projects Page Search Field](../../assets/image-2024-7-30_13-10-46.png "Projects Page Search Field")

Each project is represented by a project tile with the project name, the project creation date, a preview of the system model, shortcuts to the specific views of the system and an expandable description of the project.

Project owners can use the dropdown menu in the top right corner of the project tile to edit, export, delete or move the project to a folder. Editors and viewers see the same menu containing only the "Move to folder" entry, since folder placement is stored per user.

![Projects Page Project Options](../../assets/image-2024-7-30_13-11-38.png "Projects Page Project Options")

Projects can additionally be organised into folders. A new top-level folder is created with the "New folder" button (the folder-plus icon in the toolbar next to the search field), which asks for a folder name. On the projects list, each folder appears as a collapsible section showing its name and a count of the projects and subfolders it contains, and a separate "Ungrouped" section at the bottom holds every project that is not placed in a folder. Which folders are expanded or collapsed is remembered while navigating in and out of projects, but resets on a full page reload.

![Projects Page Folders](../../assets/projects-folders.png "Projects Page Folders")

Every folder header has a three-dot actions menu on its right offering "New subfolder", "Rename folder", "Move to folder" and "Delete folder". Folders can be nested up to seven levels deep; the "New subfolder" entry is disabled once that limit is reached. Deleting an empty folder only requires confirmation, whereas deleting a folder that still contains subfolders or projects removes its subfolders and moves its projects back to "Ungrouped". A single project is placed into a folder from the project tile's dropdown menu via "Move to folder", which opens a dialog for choosing the target folder (or "Top level" to remove it from any folder). Folder placement is stored per user, so each member organises their own view of the shared projects without affecting other members.

### Create project

Projects can be created by using the ‘+’ Button right to the search window. This button is only visible for privileged users. To create a project, a project name and optionally a description have to be provided and the 4x6 catalog that shall be used in the project has to be selected. Note that at least view permissions on the catalog that shall be used are required. Additionally the project owner can give a information classification (public, internal, confidential, highly confidential), which will be displayed in the header of each project, on each page of the pdf report and also in the name of generated Excel reports. Those informations can only be changed by the project owner.

![Projects Page Create Project Dialog](../../assets/image-2025-2-17_13-6-15.png "Projects Page Create Project Dialog")

### Import project

Project Files can be imported into ThreatSea with the <img src="../assets/avbfe351f753bcaa24ae2.png" alt="Projects Page Import Icon" style="height:1em; width:auto; vertical-align:middle;"> button and selecting a Project File (`<project name>.threatsea.json`, up to 50 MB unless your administrator set a different limit with `PROJECT_IMPORT_MAX_BODY_SIZE_MB`). Project members are not exported or imported; the importing user becomes the owner of the new project.

Importing creates a new project. References (for example `A-1`, `T-4.2`, `M-3` or `C-2`) and the ids of the diagram elements are kept, and new entries continue after the highest imported number. Importing the same file several times creates independent projects. Exports from ThreatSea 1.x (datamodel version 3) can still be imported; exports from the 2.0 alpha (datamodel version 4) cannot.

How the project gets its catalog depends on the file:

- A Project File, and an export from ThreatSea 1.x that contains its catalog, bring their own catalog. If you already have access to a catalog with the same language and identical threats and measures, it is reused, whatever its name. Otherwise a new catalog is created.
- An export from ThreatSea 1.x without a catalog opens the "Choose a catalog" dialog. Pick the catalog the project used from the "Catalog" list, which shows each catalog with its language, and click "Import". If the threats and measures of the chosen catalog are identical to those the project refers to, that catalog is used. Otherwise ThreatSea creates a new catalog named `<catalog> (<project>)` with the threats and measures the project refers to, and leaves your catalog unchanged. If you have no catalog yet, the dialog says so and offers only "Cancel": create a catalog on the Catalogs page first, then import the file again.

The icons of custom component types and component symbols are part of the file. Only the preview image of the system is left out, so the editor captures a new one the first time an editor opens an imported project.

Projects made before ThreatSea 1.0 can have points of attack on connections. Import and export keep them with their threats, and the editor shows a warning for such a project: they are no longer supported and will be removed in a future version.

In an export from ThreatSea 1.x, some threats can come from another catalog than the project's, which the export does not contain. ThreatSea then adds those catalog threats to the imported catalog, taking their description, probability and protection goals from the first of their threats, so check them after the import. The project then gets a new catalog named `<catalog> (<project>)`.

If the import fails, ThreatSea shows one of these messages:

- "This file is not a valid ThreatSea project file." Check that you picked an unmodified ThreatSea export. Below the message, a "Details" section lists the first problems found (up to 20), each with the position in the file and what is wrong there. For an export from ThreatSea 1.x, problems found while converting it to the current format point into the uploaded file; problems found after the conversion point into the converted file, and the details say so. Up to 50 problems are also written to the server log.
- "This file was created by a newer version of ThreatSea. Please update ThreatSea to import it."
- "This export is from an unsupported ThreatSea version and cannot be imported." Export the project again from a supported version or recreate it.
- "This file is too large to be imported." Ask your administrator whether the import limit can be raised.
- "The chosen catalog no longer exists. Import the file again and choose another one." The catalog was deleted, or you lost access to it, while the dialog was open.
- "The import failed on the server." Try again later; if it keeps failing, contact your administrator.

If a message shows an Error ID, give it to your administrator. It identifies the matching log entry.

The "migrate project" button <img src="../assets/images.png" alt="Projects Page Migrate Icon" style="height:1em; width:auto; vertical-align:middle;"> is a temporary feature that serves for migrating projects to the new datamodel introduced by the new measure handling in Q4 2023. Its functionality is described here: New Measure handling - Migrate Projects. It will be removed again after a grace period.

### Edit project

The project owner can change the name, description, the used catalog and the information classification via the dropdown menu in the top right of the project tile. Currently, the latter is not recommended to be used, we recommend choosing one single catalogue for the whole lifetime of a project. Future releases will improve this functionality.

![Projects Page Edit Project Dialog](../../assets/image-2025-2-17_13-10-34.png "Projects Page Edit Project Dialog")

### Export project

The project owner can export the project as a downloadable Project File named `<project name>.threatsea.json` via the dropdown menu in the top right of the project tile. The file contains the project, its catalog, assets, component types, generic threats, threats, measures, measure impacts and the system diagram including annotations. Icons of custom component types and component symbols are included; the preview image of the system is not. Project members are not exported.

If the export fails, ThreatSea shows one of these messages:

- "This project contains inconsistent data and cannot be exported." Contact your administrator and give them the Error ID shown in the message.

### Delete project

The project owner can delete the project and all its contents via the dropdown menu in the top right of the project tile. After confirming the safety dialog, this action is irreversible!

![Projects Page Delete Project Cofirmation](../../assets/image-2024-7-30_13-13-30.png "Projects Page Delete Project Cofirmation")

## Projects

Projects have seven main views, all of them accessible via the header bar:

![Project Header Bar](../../assets/image-2024-7-30_12-55-47.png "Project Header Bar")

- System – Graphical editor to model the system architecture in terms of the 4x6 model
- Assets – List of assets and their protection needs
- Threats – List of threats, their descriptions and probabilities of occurrence
- Measures – List of measures, their descriptions and implementation dates
- Risk – Risk matrix representation of the threats and their assigned measures
- Report – Settings for report documents to be generated
- Members – Project user authorizations

The views can also be accessed via the shortcuts in the single project tiles from the projects view.

### References

Every component, asset, generic threat, threat and measure carries a Reference, for example `C-3`, `A-7`, `T-4`, `T-4.2` or `M-4`. The numbers count per project and type, and threats count per generic threat. A Reference never changes, and the number of a deleted entry is not given out again.

References appear in the dialogs, the component details of the editor, the Excel export and the reports. References are kept on import; new entries continue after the highest imported number.

## System editor

The system editor is used to draw graphical representations of technical systems by decomposing these systems into single components and the connections between them.

![Editor Page View](../../assets/Editor.png "Editor Page View")

By holding the primary mouse key and moving the cursor, users can navigate through the system sketch. The top-left "focus" button <img src="../assets/images_1_.png" alt="Editor Page Focus Button" style="height:1em; width:auto; vertical-align:middle;"> allows quick navigation by centering and scaling the editor view relatively to the overall system sketch. With the "download" button <img src="../assets/download-1459070_960_720.png" alt="Editor Page Download Icon" style="height:1em; width:auto; vertical-align:middle;"> the system sketch can be downloaded as png file. For users with the `Editor` role, the same toolbar additionally offers annotation tools for adding shapes, freehand drawings and text to the system sketch (see [Annotations](#annotations)).

In the system editor, a system is represented by a set of components. A component is an arbitrary unit of a system that is a combination of one or more of the six attack points. The scope of components differs individually for each project depending on the depth of the threat analysis. For large enterprise scale threat models, a component within the system sketch might (technically) be a system on its own like a server, a client or a database, while in other projects, single applications or even processes might be modeled as dedicated components. Due to its high abstraction of technical details, the methodology works for all scopes.

### Creating a component

A component can be created by clicking with the secondary mouse button into any unoccupied space of the system editor and choosing the type of component from the menu appearing at the location of the click. Users can either select from one of the four pre-defined component types or from custom component types.

![Editor Page Create Component Menu](../../assets/image-2025-4-10_8-57-42.png "Editor Page Create Component Menu")

After selecting a component type, a pre-filled component of that type appears at the location of the initial mouse-click. The color coding of the component border indicates the attack points the component comprises:

- <span style="color: rgb(241, 210, 0);">Yellow:</span> Data Storage Infrastructure
- <span style="color: rgb(141, 90, 211);">Purple:</span> Processing Infrastructure
- <span style="color: rgb(255, 167, 95);">Orange:</span> User Interface
- <span style="color: rgb(255, 104, 189);">Pink:</span> User Behaviour

![Editor Page Attack Points on Component](../../assets/Attack_Points.png "Editor Page Attack Points on Component")

The remaining two attack points are displayed in the following color-coding in the system editor:

- <span style="color: rgb(146, 224, 251);">Light Blue:</span> Communication Interface
- <span style="color: rgb(87, 134, 255);">Blue:</span> Communication Infrastructure

### Default component types

ThreatSea provides four default component types that represent very typical infrastructure components, that are also restricted to a subset of attack points:

- User: A component representing a human user. It consists only of a "<span style="color: rgb(255, 104, 189);">user behaviour</span>" attack point, no other attack points can be enabled.
- Client: A component representing a client device. It can consist of the attack points <span style="color: rgb(241, 210, 0);">data storage infrastructure</span>, a <span style="color: rgb(141, 90, 211);">processing infrastructure</span> and a <span style="color: rgb(255, 167, 95);">user interface</span> which are all activated by default. The attack point "<span style="color: rgb(255, 104, 189);">user behaviour</span>" is disabled for this component.
- Server: A component representing a server or any backend component. It can consist of the attack points <span style="color: rgb(241, 210, 0);">data storage infrastructure</span>, a <span style="color: rgb(141, 90, 211);">processing infrastructure</span> and a <span style="color: rgb(255, 167, 95);">user interface</span> of which only the first two are activated by default. The attack point "<span style="color: rgb(255, 104, 189);">user behaviour</span>" is disabled for this component.
- Database: A component representing a data storage component. It can consist of the attack points <span style="color: rgb(241, 210, 0);">data storage infrastructure</span>, a <span style="color: rgb(141, 90, 211);">processing infrastructure</span> and a <span style="color: rgb(255, 167, 95);">user interface</span> of which only the first two are activated by default. The attack point "<span style="color: rgb(255, 104, 189);">user behaviour</span>" is disabled for this component.
- Communication infrastructure: Communication infrastructures represent infrastructures for data exchange between two or more parties, like for example the internet, but also a local WiFi network. These components do not have any other attack point than <span style="color: rgb(87, 134, 255);">Communication Infrastructure</span>. They can used to connect several other components using communication interface attack points.

### Moving a component

Users can move components within the system editor by drag and drop. The editor displays an alignment grid during this operation.

![Editor Page Grid Alignment](../../assets/image-2024-7-30_12-58-42.png "Editor Page Grid Alignment")

### Editing a component

By clicking on a component, users can open the "edit component" pop-up pane. There, in the sidebar header at the top of the pane, the user can edit the name of the component, change the component's icon with the "Change icon" <img src="../assets/change-icon.svg" alt="Editor Page Change Icon" style="height:1em; width:auto; vertical-align:middle;"> button and delete the component with the <img src="../assets/images_2_.png" alt="Editor Page Delete Icon" style="height:1em; width:auto; vertical-align:middle;"> button. The "Change icon" and delete buttons are only shown to users with the `Editor` role.

![Editor Page Edit Component Menu](../../assets/image-2025-4-10_9-5-21.png "Editor Page Edit Component Menu")

The "Change icon" button opens the "Change component icon" dialog. There the user can either pick one of the standard icons (User, Client, Server, Database, Communication Infrastructure) or upload a custom image (PNG or JPEG, up to 100 kB).

![Editor Page Change Component Icon](../../assets/change-component-icon.png "Editor Page Change Component Icon")

#### Assigning attack points

In the second part of the dialog, users can select which of the four non-communication related attack points the component comprises. As an example, a mobile client most typically consists of a <span style="color: rgb(241, 210, 0);">data storage infrastructure</span> (i.e. the phone storage), a <span style="color: rgb(141, 90, 211);">processing infrastructure</span> (i.e. the phone processor) and a <span style="color: rgb(255, 167, 95);">user interface</span> (i.e. the touchscreen UI). If a component should be displayed graphically within the system sketch but not generate any threats (<span style="color: rgb(165, 173, 186);">_out of scope_</span>), the user can deactivate all attack points with the toggle switches to achieve this behaviour.

Tipp:

- Although components out of scope do not affect the threat generation, they leverage the completeness and intuitiveness of the system sketch.

This does not hold true for <span style="color: rgb(146, 224, 251);">Communication interfaces</span> however, as they behave differently. A component can have an arbirtrary number of communication interfaces. They are listed in the component pane, where their name can be edited and where they can be deleted again. Consequently they cannot be "deactivated" like the other attack points.

Since attack points are relevant for the creation of threats, their deletion could lead to loss of work (e.g refinement of threats) as the threats related to the attack point will disappear. Therefore the deactivation or deletion of attack points in the system editor requires user confirmation.

![Editor Page Delete Component Confirmation](../../assets/image-2025-1-10_15-3-57.png "Editor Delete Compoment Confirmation")

When a point of attack has been selected in the sidebar, the sidebar header shows a breadcrumb of the form _ComponentName > Point-of-attack-type_. Clicking the component name returns to the component view without having to click on the canvas.

![Editor Sidebar Breadcrumb](../../assets/sidebar-breadcrumb-poa.png "Editor Sidebar Breadcrumb")

#### Assigning assets

The third part of the dialog displays a color-coded overview of the asset assignments to the single attack points. In the example below, the purple dot indicates that the asset "Customer account data" is processed by the selected component ("Customer mobile client"), more concretely, that the asset is assigned to the "Processing Infrastructure" attack point of the selected component. The logic for communication interfaces is a little bit different: Here, a full light-blue dot means that the asset "Customer account data" is received via **all** communication interfaces of the component (GSM, WiFi), where a half light-blue dot (like for the asset "payment data") means that the asset is assigned to at least one but not all of the communication interfaces of the component.

With the "Set All" and "Unset All" buttons, users have a quick possibility to assign or unassign a single asset to or from **all** attack points which the selected component comprises.

![Editor Page Edit Component Menu Details](../../assets/image-2025-4-10_9-25-36.png "Editor Page Edit Component Menu Details")

Asset names in the sidebar are clickable shortcuts: clicking a name opens the "Edit asset" dialog directly on top of the system editor, so users do not have to navigate to the Assets page to adjust protection needs while refining the system model. Hovering an asset name in a POA sidebar additionally shows a small preview with the asset's protection-need values in the shorthand `(C <confidentiality> / I <integrity> / A <availability>)`.

![Editor Sidebar Asset Hover Preview](../../assets/asset-hover-popper.png "Editor Sidebar Asset Hover Preview")

### Custom component types

Besides the four generic component types "Users", "Client", "Server" and "Database", users can also create custom component types individually for each project. The list of custom component types that exist within the project is displayed after clicking on "Custom" when creating a new component.

![Editor Page Custom Components](../../assets/image-2024-7-30_13-15-10.png "Editor Page Custom Components")

Custom component types have to be created once and afterwards can be used within the project in which they have been created. A new custom component type can be created by clicking on the + Button when creating a new component.

![Editor Page Create Custom Component Button](../../assets/image-2024-7-30_13-3-7.png "Editor Page Create Custom Component Button")

Users have to provide the following information for the component type:

- Name: Name of the custom component type
- Icon (optional): Icon that should be displayed within the system sketch for each component of the component type. Only PNG or JPEG files up to 100 kB can be used.
- Attack Points: With the attack point toggles, users can specify, which attack points (out of the four non-communication related attack points) should be activated by default for each component of the component type

![Editor Page Create Custom Component Menu](../../assets/image-2024-7-30_13-4-30.png "Editor Page Create Custom Component Menu")

After initial creation, the custom component type appears in the list of custom component types and can be used to create new components.

![Editor Page Custom Component](../../assets/image-2024-7-30_13-5-12.png "Editor Page Custom Component")

### Assigning assets to specific attack points of components

Besides the "Set All"/"Unset All" buttons in the "Edit component" dialog, users can assign assets to a specific attack point of a component. This can be achieved by clicking on the respective color-coded part of the border of the component. In the example below, clicking on the yellow part of the border opens the dialog that allows the user to assign assets specifically to the attack point "Data Storage Infrastructure" of the component "Client" with the toggle switches.

![Editor Page Component Connection](../../assets/image-2023-11-10_20-30-51.png "Editor Page Component Connection")

For communication interfaces, as there can be more than one of them, clicking on the light-blue border of the component opens a context menu, in which the user can select the specific interface they want to assign assets to:

![Editor Page Component Communication Interface](../../assets/image-2025-4-10_9-30-30.png "Editor Page Component Communication Interface")

Clicking on one of the entries leads to the same dialog as shown before, where the user can assign assets to the communication interface.

### Communication infrastructure and communication interfaces

Users can connect components to visualize a communication relationship between them by using the attack point types "Communication Interface" and "Communication Infrastructure", visualized in the following color-coding:

- <span style="color: rgb(146, 224, 251);">Light Blue:</span> Communication Interface
- <span style="color: rgb(87, 134, 255);">Blue:</span> Communication Infrastructure

#### Creating a communication interface

Users can create a communication interface at a component by clicking on the <img src="../assets/connect-plug-icon-linear-logo-mark-in-black-and-white-vector.jpg" alt="Editor Page Connect Icon" style="height:1em; width:auto; vertical-align:middle;">button that is displayed in the bottom-right corner of a component and selecting "Create New" in the list of communication interfaces. They can give a name and select an icon for the new communication interface. A default icon is already preselected, so the interface can be created without opening the icon picker.

![Editor Page Create Communication Interface Button](../../assets/image-2025-4-10_17-3-28.png "Editor Page Create Communication Interface Button")

![Editor Page Create Communication Interface Dialog](../../assets/image-2025-4-10_17-5-3.png "Editor Page Create Communication Interface Creation Dialog")

#### Editing communication interfaces and assigning assets

Communication interface can either be edited or deleted via the previously shown "edit component" dialog or users can select the light blue border of the component, then select the desired communication interface and then edit/delete the interface or assign assets to the interface.

![Editor Page Communication Interface Menu](../../assets/image-2025-4-10_17-9-40.png "Editor Page Communication Interface Menu")

![Editor Page Communication Interface Component Menu](../../assets/image-2025-4-10_17-10-2.png "Editor Page Communication Interface Component Menu")

In the selected-component sidebar, each communication interface now appears as a clickable label. Clicking the name navigates the sidebar directly into the interface's detail view, where assets can be assigned. To rename an interface without leaving the list, users with the `Editor` role (or higher) can click the <img src="../assets/image-2023-11-10_23-40-55.png" alt="Edit Icon" style="height:1em; width:auto; vertical-align:middle;"> icon next to the interface; the name becomes an input field and the new name is saved on `Enter` or when the field loses focus. The <img src="../assets/images_2_.png" alt="Delete Icon" style="height:1em; width:auto; vertical-align:middle;"> button next to it deletes the interface as before.

![Editor Sidebar Interface Inline Edit](../../assets/interface-inline-edit.png "Editor Sidebar Interface Inline Edit")

When a communication interface has been selected, the sidebar header shows a breadcrumb of the form _ComponentName > Interface: \<name\>_. Clicking the component name returns to the component view.

![Editor Sidebar Breadcrumb Interface](../../assets/sidebar-breadcrumb-interface.png "Editor Sidebar Breadcrumb Interface")

#### Connecting communication interfaces to communication infrastructures

Users can connect communication interfaces to communication infrastructures to visualize networks. This can be achieved by opening the list of interfaces via the <img src="../assets/connect-plug-icon-linear-logo-mark-in-black-and-white-vector.jpg" alt="Editor Page Link Icon" style="height:1em; width:auto; vertical-align:middle;"> button or the light blue component border and then selecting the <img src="../assets/Wifi-Tethering--Streamline-Outlined-Material-Symbols.png" alt="Editor Page Connection On Icon" style="height:1em; width:auto; vertical-align:middle;"> icon.

![Editor Page Communication Interface Connection Symbol On](../../assets/image-2025-4-10_17-17-26.png "Editor Page Communication Interface Connection Symbol On")

The mouse pointer then drags a blue line from the selected component. The user then can assign the target of the communication flow by clicking on one of the + buttons of the target component (of type <span style="color: rgb(87, 134, 255);">Communication Infrastructure</span>). The creation of a communication flow can be aborted by clicking into an empty space in the editor grid.

Note: when the source component is of type "user", the drag preview and the resulting connection are rendered in pink instead of blue. See [User components](#user-components) for details.

![Editor Page Component Communication Infrastructure Connection Dotted](../../assets/image-2025-4-10_17-20-16.png "Editor Page Component Communication Infrastructure Connection Dotted")

When completing the communication relationship, ThreatSea creates a visual connection between the component and the communication infrastructure.

![Editor Page Component Communication Infrastructure Connection](../../assets/image-2025-4-10_17-20-54.png "Editor Page Component Communication Infrastructure Connection")

With the <img src="../assets/Wifi-Tethering-Off--Streamline-Sharp-Material-Symbols.png" alt="Editor Page Connection Off Icon" style="height:1em; width:auto; vertical-align:middle;"> button, users can remove an existing connection from a single communication interface.

![Editor Page Communication Interface Connection Symbol Off](../../assets/image-2025-4-10_17-27-46.png "Editor Page Communication Interface Connection Symbol Off")

#### Editing communication infrastructures

When clicking on a communication infrastructure, users can edit the name of the infrastructure and assign assets to this attack point by using the "Set All"/"Unset All" buttons. With the top-right <img src="../assets/images_2_.png" alt="Editor Page Delete Icon" style="height:1em; width:auto; vertical-align:middle;"> button the user can delete the communication infrastructure. This action does not affect the communication interfaces linked to that communication infrastructure, only the visual connection is deleted. In the "Connected Components" part, clicking a connected component's name navigates directly to that component's sidebar view — if the connection runs through a specific communication interface, the interface detail view is opened automatically. The <img src="../assets/images_2_.png" alt="Editor Page Delete Icon" style="height:1em; width:auto; vertical-align:middle;"> button next to each entry removes the connection.

![Editor Page Communication Infrastructure Menu](../../assets/image-2025-4-10_17-21-48.png "Editor Page Communication Infrastructure Menu")

Tipp:

- Users can also individually name connections by clicking on the connection itself. This allows giving more context information in the system model, e.g. protocol or directional information.

![Editor Page Communication Infrastructure Name](../../assets/image-2025-4-10_17-25-0.png "Editor Page Communication Infrastructure Name")

### User components

Components of type "user" cannot be assigned with other attack points than "User behaviour" as they represent a concrete user group. Similarly to communication connections, user can be connected to other components to indicate that the specific user group uses this component. This assignment is only a graphical illustration within the editor and has no effect on the threat generation.

To make user interactions visually distinct from regular communication flows, ThreatSea renders any connection where one endpoint is a "user" component in <span style="color: rgb(255, 104, 189);">pink</span> instead of the default <span style="color: rgb(87, 134, 255);">blue</span> used for communication connections. The pink matches the user component's own border color (the "User behaviour" attack point). This is purely a visual cue and does not affect threat generation.

![Editor Page User Component](../../assets/image-2024-7-30_13-58-48.png "Editor Page User Component")

### Annotations

Besides modelling components and their connections, users can add freeform annotations to the system sketch. Annotations are graphical markup — shapes, freehand drawings and text — that can be used to highlight areas, group components visually or leave notes for collaborators. Like user connections, annotations are purely visual and have no effect on the threat generation. The annotation tools are only available to users with the `Editor` role (or higher).

![Editor Annotation Toolbar](../../assets/editor-annotations-toolbar.png "Editor Annotation Toolbar")

#### The annotation toolbar

The annotation tools are located on the left edge of the editor, below the "focus" and "download" buttons. The following tools are available:

- Shapes: opens a small popover with four shape tools — Rectangle, Circle, Line and Arrow.
- Pencil: a freehand drawing tool.
- Text: places a text box on the canvas.

Clicking a tool activates it (the button is highlighted); clicking the active tool again deactivates it. While a shape or the pencil tool is active, a color picker appears next to the toolbar for choosing the annotation color.

![Annotation Shapes Popover](../../assets/shapes-popover-open.png "Annotation Shapes Popover")

#### Drawing shapes and lines

To draw a shape, open the Shapes popover and select Rectangle, Circle, Line or Arrow. The mouse pointer turns into a crosshair. Click and drag on the canvas to draw the shape in the currently selected color. After a shape, line or arrow has been drawn, the tool deactivates automatically, so each click of a shape tool draws a single annotation.

![Rectangle and Arrow Annotations](../../assets/rectangle-and-an-arrow-on-the-canvas.png "Rectangle and Arrow Annotations")

#### Freehand drawing

The Pencil tool lets users draw freehand lines. Select the tool and drag across the canvas to draw. Unlike the shape tools, the pencil stays active after each stroke, so several strokes can be drawn in a row.

#### Adding text

Select the Text tool — the mouse pointer turns into a text cursor — then click on the canvas to place a text box (or drag to size it). The box is created empty and immediately switches to edit mode, so the text can be typed right away. Press `Escape` or click somewhere else to finish editing; a text box that is left empty is discarded automatically.

To edit an existing text annotation again, double-click it (or click it once to select it and then click a second time).

While a text annotation is selected or being edited, a small formatting toolbar appears next to it (above the text, or below when there is no room). It provides:

- a color picker for the text color,
- Bold, Italic and Underline toggles,
- a font-size selector (from 12 to 48),
- a delete button.

![Text Annotation Formatting Toolbar](../../assets/text-annotation-edit.png "Text Annotation Formatting Toolbar")

#### Choosing a color

The color picker offers six preset colors (black, red, green, blue, pink and yellow). For any other color, click the "+" button to open the system color picker and choose a custom color. The selected color is remembered per project and used as the default for new shapes and freehand drawings. New text annotations always start black; their color can be changed afterwards from the text formatting toolbar or the sidebar.

#### Selecting, editing and deleting annotations

When no annotation tool is active, clicking an annotation selects it. Selected annotations show handles and can be moved by drag and drop or resized via the handles. The sidebar then displays an "Annotation" panel that also names the annotation's type (for example "Annotation: Arrow") with the available options:

- Color: change the color of the selected annotation.
- Delete (trash icon) button in the top-right corner: delete the selected annotation (requires `Editor` role).

![Selected Annotation Sidebar Panel](../../assets/selected-annotation-sidebar-panel.png "Selected Annotation Sidebar Panel")

## Assets

The assets view visualizes the results of the protection need analysis for the system. It contains a list of all assets, their individual protection needs for the three protection goals **confidentiality**, **integrity** and **availability**, as well as their creation date.

![Assets Page View](../../assets/image-2024-7-30_14-16-36.png "Assets Page View")

Each column header contains a filter field. The filters match any part of the value, regardless of upper and lower case, and an asset is listed if it matches all filters. The arrow next to a column name collapses its filter field, and "Clear filters" resets all filters. Clicking a column name sorts the list by that column, ascending first and descending on the next click; by default it is sorted by name.

With "Customize view", users can show and hide columns; the description and creation date columns are hidden by default. Showing the date column allows sorting the assets by their creation date. Columns can be resized by dragging the border of their header. Both settings are kept per project until the browser tab is closed or the user logs out.

Long names and descriptions wrap onto a second line and the row grows to fit them. Text that needs more than two lines ends in "…"; hovering over it, or moving the keyboard focus to it, shows the full text. The complete description is shown when the asset is opened.

### Creating an asset

Users can create new assets with the "Add Asset" button above the list.

![Assets Page Create Asset Button](../../assets/image-2024-7-30_14-14-35.png "Assets Page Create Asset Button")

In the following dialog, users can give a name, a description and protection need values in a range from 1 to 5 according to the 4x6 impact scale for the asset.

![Assets Page Create Asset Dialog](../../assets/image-2024-7-30_14-16-5.png "Assets Page Create Asset Dialog")

Tipp:

- It is highly recommended to give extensive descriptions of the assets as well as justifications for the choice of the impact ratings in the description field. This allows a better understanding of the system and traceability of the decisions that have been made during the protection need analysis.

### Editing an asset

Clicking on an asset entry opens the same dialog as when creating an asset that allows the user to (re-)edit all values.

![Assets Page Edit Asset](../../assets/image-2024-7-30_14-17-30.png "Assets Page Edit Asset")

![Assets Page Edit Asset Dialog](../../assets/image-2024-7-30_14-17-54.png "Assets Page Edit Asset Dialog")

Assets can also be edited directly from the **System editor**: clicking an asset name in the sidebar opens the same dialog over the editor canvas, and closing the dialog returns to the system view. The resulting URL (`/projects/<projectId>/system/assets/<assetId>/edit`) is shareable.

### Deleting an asset

Users can delete an asset via the <img src="../assets/images_2_.png" alt="Assets Page Delete Icon" style="height:1em; width:auto; vertical-align:middle;"> button in the respective row of the asset. A safety dialog has to be confirmed.

![Assets Page Delete Asset Confirmation](../../assets/image-2024-7-30_14-18-27.png "Assets Page Delete Asset Confirmation")

## Threats

The threats view is one of the core features of ThreatSea. It lists the threats that are relevant for the system, grouped by **generic threats**:

- A **generic threat** is created from a threat of the project's catalogue for one attack point of a component. It is read-only and carries no risk of its own. Its row shows the name in bold, the component, the point of attack, the attacker and the number of its threats.
- The **threats** below a generic threat are the concrete threat scenarios that users refine and assess. Users can add further threats to a generic threat to describe different scenarios, for example with different probabilities.

Clicking a generic threat row (or its arrow) expands or collapses its threats. The button to the left of "Customize view" expands or collapses all generic threats at once.

<!-- Screenshot outdated: shows the flat threats list from before the generic threat rework. Replace with the generic threats list. -->

![Threats Page View](../../assets/image-2024-7-31_9-46-20.png "Threats Page View")

For each threat, the list contains the following information:

- **Name:** Name of the threat
- **Description:** Description of the threat (hidden by default, see "Customize view" below)
- **Assets:** Number of assets that are affected by the threat scenario (hidden by default, see "Customize view" below)
- **Protection Goals:** The protection goals the threat scenario applies to, shown as "C I A" for confidentiality, integrity and availability (in German "Vt In Vf" for Vertraulichkeit, Integrität and Verfügbarkeit). The goals that apply are shown in bold, the others are greyed out. The column is hidden by default, see "Customize view" below.
- **Component:** Name of the component that is affected by the threat scenario
- **Point of Attack:** Type of the attack point in the component that is affected by the threat scenario, as used in the 4x6 methodology (data storage infrastructure, processing infrastructure, user interface, user behaviour, communication interface, communication infrastructure)
- **Attacker:** Type of attacker that is involved in the threat scenario, as used in the 4x6 methodology (unauthorized parties, system users, application users, administrators)
- **Probability:** (Gross) probability value for the risk that is associated with the threat scenario (hidden by default, see "Customize view" below)
- **Damage:** (Gross) impact value for the risk that is associated with the threat scenario (hidden by default, see "Customize view" below)
- **Risk:** (Gross) risk value that is associated with the threat scenario
- **Status:** Assessment status of the threat (see below)

To keep the list compact, the column headers of the numeric values are abbreviated: "P" for Probability, "D" for Damage and "R" for Risk (in German "EW" for Eintrittswahrscheinlichkeit, "S" for Schaden and "R" for Risiko). The header of the protection goals column reads "CIA" (in German "Schutzziele"). Hovering over an abbreviation shows the full column name.

Each column header contains a filter field. Text filters match any part of the value, regardless of upper and lower case; the status filter offers a selection. The assets filter matches the names of the assets a threat affects, not their number: a threat is listed if any of its asset names contains the text. The protection goals, point of attack and attacker filters offer a selection with checkboxes: ticking one or more values lists the threats that have at least one of them, and "All" means nothing is ticked. A generic threat stays in the list as long as one of its threats matches the filters, so filtering for a probability, for example, shows the generic threats that have a threat with this probability. If the generic threat itself matches a filter on its name, component, point of attack or attacker, all of its threats are listed for that filter; filters on the other columns still apply to each threat. While the filters hide some of a generic threat's threats, its count shows how many of them are listed, for example "1 of 3 threats". The arrow next to a column name collapses its filter field, and "Clear filters" resets all filters. The number next to "Threats found" counts the listed generic threats.

Clicking a column name sorts the list by that column, ascending first and descending on the next click; by default it is sorted by name. Generic threats always keep their threats directly below them. Sorting by a column of the generic threat itself (name, component, point of attack, attacker) orders the generic threats by that value. Sorting by a column that only the threats have values for (for example risk, probability or status) orders the threats within each generic threat and ranks the generic threats by their first threat in that order, so sorting by risk in descending order lists the generic threat with the highest-risk threat first; all generic threats are expanded so the sorted values are visible. The status is sorted in the order "New", "In progress", "Finalized", "Out of scope". The protection goals column cannot be sorted. The list is shown in pages of generic threats: each page holds the chosen number of generic threats together with all of their threats, so expanding a generic threat never moves its threats to the next page.

With "Customize view", users can show and hide columns. The description, assets, protection goals, probability and damage columns are hidden by default to leave room for the columns that are needed most; each of them can be shown again at any time. Columns can be resized by dragging the border of their header. Both settings are kept per project until the browser tab is closed or the user logs out.

Long texts, such as names, components or points of attack, wrap onto a second line and the row grows to fit them. Text that needs more than two lines ends in "…"; hovering over it, or moving the keyboard focus to it, shows the full text.

The status of a threat shows how far its assessment has progressed:

- <span style="color: rgb(48, 113, 176)">**New:**</span> The threat was generated or added and has not been assessed yet.
- <span style="color: rgb(252, 172, 12)">**In progress:**</span> The threat is being refined. A new threat changes to "In progress" as soon as it is saved in the "Edit Threat" dialog.
- <span style="color: rgb(103, 173, 91)">**Finalized:**</span> The assessment of the threat is complete. Applying a measure that sets the threat out of scope also finalizes a new or in-progress threat.
- <span style="color: rgb(84, 101, 129)">**Out of scope:**</span> The user decided that the threat is not part of the assessment. Its net risk is 0 and it is not shown in the risk matrix.

Finalized and out-of-scope threats are displayed dimmed in the list.

<!-- Screenshot outdated: shows threats marked as "edited" in grey, which the status replaced. Replace with the status column and dimmed finalized/out-of-scope rows. -->

![Threats Page Edited Threat](../../assets/image-2024-7-31_9-47-52.png "Threats Page Edited Threat")

ThreatSea generates the generic threats by applying the threat catalogue that is assigned to the project to the attack points in the system sketch. As soon as an attack point has assets assigned, the first threat of each of its generic threats is created with the values of the catalogue. Each time the system sketch or the asset analysis is changed, the list is updated accordingly:

- If all assets are removed from an attack point, its threats are hidden. They reappear, including their refinements, when assets are assigned to the attack point again.
- If an attack point is removed, its generic threats and their threats are deleted.

Tipp:

- When refining the threats, it is highly recommended to develop an individual way of going through the threats in some kind of systematic order.
- When hovering over the number of assets for a threat, a popup is displayed with the names of the assets and their protection need values for confidentiality, integrity and availability.

<!-- Screenshot outdated: shows the asset popup in the flat threats list. Replace with the popup in the generic threats list. -->

![Threats Page Threat Tooltip](../../assets/image-2024-7-31_9-51-11.png "Threats Page Threat Tooltip")

### Adding a threat

Users can add a threat to a generic threat with the "Add Threat" button in the row of the generic threat. The new threat is named after the generic threat with the suffix "(new)", takes over the values of the catalogue and is shown below the generic threat right away.

### Editing a threat

Users can edit a threat scenario by clicking on the respective threat in the threats list, which opens the "Edit Threat" dialog. The dialog also stays open when the page is reloaded in the browser.

<!-- Screenshot outdated: shows the dialog before the generic threat rework (with the "Done editing" checkbox). Replace with the current dialog including the status selection. -->

![Threats Page Edit Threat Dialog](../../assets/edit-threat-dialog.png "Threats Page Edit Threat Dialog")

The top row of this dialog contains the base information of the threat:

- **Attacker:** Type of attacker that is involved in the threat scenario, as used in the 4x6 methodology (unauthorized parties, system users, application users, administrators)
- **Component-Type:** Type of attack point in the component that is affected by the threat scenario, as used in the 4x6 methodology (data storage infrastructure, processing infrastructure, user interface, user behaviour, communication interface, communication infrastructure)
- **Component:** Name of the component that is affected by the threat scenario

The main part of the dialog is the "THREAT" tab, where the user can refine the threat during the threat assessment (i.e., refine the generated 4x6 threat scenario to a concrete threat scenario instance that could occur in the system under consideration). The values for "Name", "Description" and "Probability" are filled with the values defined in the catalogue used in the project. When refining a threat, the user can give custom text values for the threat scenario name and description and fill the probability value for the associated risk in a range from 1 to 5 according to the 4x6 probability scale. The name and original description of the generic threat can be shown between the name and the description fields with the "Generic threat description" toggle; they cannot be edited.

With the "Status" selection, the user sets the assessment status of the threat to "In progress", "Finalized" or "Out of scope". "New" cannot be selected, because a threat that is being edited is in progress: saving a new threat changes its status to "In progress".

The "Risk" block on the right of the "THREAT" tab shows a live preview of the gross risk (probability × damage) and the net risk (after the measures assigned to the threat). Both values are color-coded according to the project's line of tolerance and update as the probability, the protection goal toggles or the status change. For an out-of-scope threat, the net risk is 0.

The "Save" button is only enabled after something has been changed. If the user tries to reload or close the page, or to leave ThreatSea, with unsaved changes, the browser asks for confirmation. Closing the dialog with "Cancel" or by clicking outside of it discards unsaved changes without asking.

Tipp:

- It is highly recommended to give extensive descriptions of the real-world instantiations of the threats as well as justifications for the choice of the probability ratings in the description field. This allows other users to get a better understanding of the system and the decisions that have been made during the threat analysis. It might also be helpful to already note measures as comments during this step if they come up during the discussion.
- With the toggle switches for the three protection goals confidentiality, integrity and availability, users are able to exclude protection need values of the affected assets from the risk calculation for the specific threat scenario. E.g., if a threat only threatens the confidentiality of the associated assets, the user can disable integrity and availability for the risk calculation. A very common, real-world example for this is unauthorized parties destroying some piece of equipment. This ruins availability but doesn't affect confidentiality at all.
- To exclude a single threat from the assessment, set its status to "Out of scope" instead of disabling all protection goals.
- The "ASSETS" tab within the edit threat dialog is an additional informative tab that quickly allows the user to see an overview of the assets that are impacted by the threat scenario, including their protection need values.

<!-- Screenshot outdated: shows the "ASSETS" tab of the dialog before the generic threat rework. Replace with the current dialog. -->

![Threats Page Edit Threat Assets](../../assets/image-2024-7-31_9-53-53.png "Threats Page Edit Threat Assets")

### Duplicating a threat

In some cases it is necessary to duplicate a threat. This usually happens when there are different threat scenarios which greatly differ in their probability for the different protection goals. In most cases it is sufficient to focus on the worst-case scenario but sometimes it might be necessary to explicitly highlight this difference in the threat list and to duplicate the threat scenario. E.g., given above example about destroying equipment, there might also be other physical attacks from unauthorized parties which actually pose a risk to confidentiality but are more difficult to execute than simply swinging a hammer at the equipment and therefore have a lesser probability of occurrence.

Users can duplicate a threat scenario by using the <img src="../assets/content-copy.png" alt="Assets Page Copy Icon" style="height:1em; width:auto; vertical-align:middle;"> button in the row of the respective threat. The threat is duplicated below the same generic threat with all values including the description copied. The name of the copy gets the suffix "(Copy)" and its status is "New".

### Deleting a threat

Users can delete a threat scenario by using the <img src="../assets/images_2_.png" alt="Assets Page Delete Icon" style="height:1em; width:auto; vertical-align:middle;"> button in the row of the respective threat. **Deleting cannot be reverted**, so a safety dialog asks for confirmation first. A threat that is still "New" and has no measures applied is deleted without the safety dialog; this includes copies made with "Duplicate", even though they carry the values of the original. The only threat of a generic threat cannot be deleted; ThreatSea shows a notice instead, so that every generic threat keeps at least one threat.

## Measures

The measures view lists all security measures that are planned or already implemented to reduce the risks related to the system and contains the following information:

- Name: Name of the security measure
- Description: Description of the security measure (hidden by default, see "Customize view" below)
- Scheduled at: (Planned) implementation date of the security measure

![Measures Page View](../../assets/image-2024-7-30_13-18-56.png "Measures Page View")

Each column header contains a filter field. The filters match any part of the value, regardless of upper and lower case, and a measure is listed if it matches all filters; filtering the "Scheduled at" column for "Not scheduled yet" lists the measures without a date. The arrow next to a column name collapses its filter field, and "Clear filters" resets all filters. Clicking a column name sorts the list by that column, ascending first and descending on the next click; by default it is sorted by name.

With "Customize view", users can show and hide columns. Columns can be resized by dragging the border of their header. Both settings are kept per project until the browser tab is closed or the user logs out.

Long names and descriptions wrap onto a second line and the row grows to fit them. Text that needs more than two lines ends in "…"; hovering over it, or moving the keyboard focus to it, shows the full text. The complete description is shown when the measure is opened.

Tipp:

- Use major release dates to assign measures to implementation cycles or phases.

### Creating a measure

Users can create new measures with the "Add Measure" button above the list.

![Measures Page Create Button](../../assets/image-2024-7-30_13-19-27.png "Measures Page Create Button")

In the following dialog, users can give a name, a description and the (planned) implementation date for the measure. Dates can either by typed in the German format DD.MM.YYYY or chosen from the date picker shown after clicking on the calendar symbol to the right of the date field.

![Measures Page Add Measure Dialog](../../assets/image-2024-7-30_13-26-12.png "Measures Page Add Measure Dialog")

### Editing a measure

Users can edit a measure by clicking on the respective entry in the measure list which opens the "Edit Measure" dialog. The "Edit Measure" dialog provides two tabs, one for editing the base data and the other one for applying the measure to threat scenarios.

#### Editing measure base data

In the "MEASURE" tab of the "Edit Threat" dialog, users can edit the name, the description and the (planned) implementation date of the selected measure. Dates can either by typed in the German format DD.MM.YYYY or chosen from the date picker shown after clicking on the calendar symbol to the right of the date field.

![Measures Page Edit Measure Dialog](../../assets/image-2024-7-30_13-28-26.png "Measures Page Edit Measure Dialog")

#### Applying a measure to threats

The "THREATS" tab of the "Edit Measure" dialog displays the user a list of all threat scenarios which are impacted (i.e., mitigated) by the measure. For each impacted threat scenario it contains the following information:

- **Threat:** Name of the affected threat scenario
- **Component:** Name of the component which is involved in the threat scenario
- **net Probability:** Probability value of the risk after the measure has been applied. All other measures are not considered in this calculation. If the measure does not impact the probability of the risk, this field contains the value "no Impact"
- **net Damage:** Damage value of the risk after the measure has been applied. All other measures are not considered in this calculation. If the measure does not impact the damage of the risk, this field contains the value "no Impact"

Users can sort the list of measures according to each of these information in ascending or descending order or search for specific threats that are already impacted by the measure. The search covers the names and the descriptions of the threats.

![Measures Page Edit Measure List of Threats](../../assets/image-2023-11-10_23-12-3.png "Measures Page Edit Measure List of Threats")

With the + button, users can apply the measure to other threat scenarios.

![Measures Page Edit Measure Apply Threat](../../assets/image-2024-7-31_9-58-5.png "Measures Page Edit Measure Apply Threat")

In the "Threat" dropdown, the user can select the threat scenario to which the measure shall be applied. If the measure has already been applied to a threat before, threats with the same attack point type / attacker type combination appear at the top of the dropdown list as "Suggested Threats".

![Measures Page Edit Measure Suggested Threats](../../assets/image-2024-7-31_9-59-29.png "Measures Page Edit Measure Suggested Threats")

It doesn't make sense to apply a measure to a threat twice, so ThreatSea doesn't allow this. To make this transparent, the threats the measure has already been applied to are listed at the end of the drop-down as greyed out.

After selecting the threat scenario to which the measure shall be applied, the user may give a detailed description of how the measure impacts the threat. Users can select if the measure influences probability and/or damage values of the threat scenario by ticking the respective checkboxes. Typically, measures only influence probability values which is why only "Influences Probability" is selected by default. The user then can give net probability and/or damage values in a range from 1 to 5 according to the 4x6 scales. Both input fields for these values show the current gross probability and damage values of the risk greyed out and in the label. The actual value or values have always to be entered, even if there is no change, i.e. the measure has not enough impact to change the rating on the 4x6 scale at least one step.

The input fields don't take into account other measures applied but always show the gross values. As of now, ThreatSea does neither take the timeline into account nor take note of interdependencies between measures. Those things can be documented in the "Description" field but have to be incorporated into the risk values manually.

As of now, ThreatSea doesn't allow the increase of risk values. If an applied measure lowers probability or damage or sets the risk out of scope, later (in terms of the timeline) applied measures can't reintroduce the risk or increase the risk value. The gross values also can never be exceeded.

With the "Sets the threat out of scope", the user can indicate that after the measure has been applied, the threat is no longer in scope of the threat assessment. This feature can be used to indicate e.g. a risk transfer, i.e. if for example the risk ownership is transferred to a different party.

#### Editing the effect of a measure on a threat

Via the <img src="../assets/image-2023-11-10_23-40-55.png" alt="Measures Page Delete Icon" style="height:1em; width:auto; vertical-align:middle;"> buttons in the threat list shown in the "THREATS" tab of the "Edit Measure" dialog, users can edit the impact that a measure has on a specific threat. The displayed dialog afterwards is the same as for a applying a measure to threats but the selected threat is locked.

![Measures Page Edit Measure Edit Impact](../../assets/image-2024-7-31_9-58-5.png "Measures Page Edit Measure Edit Impact")

#### Editing a threat

When clicking on the name of a threat in the threat list shown in the "THREATS" tab of the "Edit Measure" dialog, the respective "Edit Threat" dialog is opened, where the user can view and edit the respective threat.

#### Deleting the effect of a measure on a threat

Users can delete the effect of a measure on a threat scenario with the <img src="../assets/images_2_.png" alt="Measures Page Delete Icon" style="height:1em; width:auto; vertical-align:middle;"> buttons in the threat list shown in the "THREATS" tab of the "Edit Measure" dialog. A safety dialog is shown before actually deleting the entry.

Known Issue:

- After closing any dialog created from the "THREATS" tab, ThreatSea jumps back to the "MEASURE" tab.

### Duplicating a measure

Users can copy a measure by using the button in the row of the respective threat scenario. This operation opens the "Add Measure" dialog with the respective fields prefilled with the description of the original measure and its name, prefixed with the words "Copy of". Neither the scheduled date nor the threat assignments are copied. If the user doesn't confirm this dialog with "Save", no action is taken.

### Deleting a measure

Users can delete measures with the <img src="../assets/images_2_.png" alt="Measures Page Delete Icon" style="height:1em; width:auto; vertical-align:middle;"> buttons in the measure list and have to confirm the safety dialog.

## Risk

The risk view provides the user with the full risk profile of the system, including all threats from the threats view, all measures from the measures view and the change of the risk profile over time. For each different (planned) implementation date of a new measure, a new point in the timeline within the risk view is created. Users can switch between the different points in time and see the effects of the newly implemented measures visualized in the risk matrix on the left side.

![Risk Page View](../../assets/image-2023-11-11_11-4-52.png "Risk Page View")

The risks are color-coded in the three risk categories <span style="color: rgb(51, 153, 102)">**Low**</span>, <span style="color: rgb(255, 204, 0)">**Medium**</span> and <span style="color: rgb(255, 0, 0)">**High**</span>. Users can adapt this color-coding with the "Line of Tolerance" bar below the risk matrix, where they can move the boundaries of the range of low and high risks.

![Risk Page Risk Matrix](../../assets/image-2023-11-11_11-25-47.png "Risk Page Risk Matrix")

The risk matrix shows the absolute number of risks in a 5x5 matrix based on the 4x6 scales. While by default all threats are displayed in the "Threats" scroll panel in the middle of the screen, users can use the risk matrix to filter the threat list for all threats with risks of a specific probability/impact combination. For example, by clicking in the panel at position probability 3 and impact 3, the threat list is filtered for all threats with an occurrence probability of 3 and impact 3. Since the risk matrix is generated to reflect the selected point within the timeline, the filter does so too, meaning if a specific date is selected on the timeline and the user filters for a specific field of the risk matrix, the net probability and net impact values at this point within the timeline are used for the filter calculation. Clicking on an already selected field of the matrix resets the filter to show all risks. Threats that are out of scope are not shown in the risk matrix, and threats without assets and without risk are not listed.

![Risk Page Risk Matrix Selected Threats](../../assets/image-2023-11-11_11-14-26.png "Risk Page Risk Matrix Selected Threats")

Within the "Threats" scroll panel, all threats matching the selected filter (or unfiltered) are displayed with the following information:

- **Name:** Name of the threat scenario
- **Probability:** Net probability value of the risk at the current selected point in the timeline
- **Risk:** Overall net value of the risk at the current selected point in the timeline
- **Component:** Name of the component involved in the threat scenario

Users can sort the list of threats according to each of these information in ascending or descending order or search for specific threats. The search covers the name of the threat, its description, the component, the point of attack and the attacker.

The user can select an entry in the list of threats to display the measures that have an impact on this specific risk in the right scroll panel. Independently of the selected point within the timeline, all measures assigned to the risk will appear, the selected point in the timeline only influences the filtering and color-coding. Note that if the user has a risk selected in a filtered list and then changes the point within the timeline, the risk might drop out of the filter, if the time selection changes the net risk of the risk. In the "Measures" scroll panel, the user can sort all measures applied to risk according to their name and their (planned) implementation date in ascending or descending order.

![Risk Page Selected Threat Assigned Measures](../../assets/image-2023-11-11_11-31-33.png "Risk Page Selected Threat Assigned Measures")

By clicking on the threat name the user can also quickly access the threat details with the "Edit Threat" dialog.

![Risk Page Threat List Access Threat Details](../../assets/image-2023-11-11_11-51-19.png "Risk Page Threat List Access Threat Details")

### Applying a measure to a risk

When a risk is selected, users can apply a measure to the risk with the + button above the "Measures" scroll panel.

![Risk Page Apply Measure on Threat](../../assets/image-2023-11-11_11-53-9.png "Risk Page Apply Measure on Threat")

![Risk Page Apply Measure Dialog](../../assets/image-2023-11-11_11-56-13.png "Risk Page Apply Measure Dialog")

In the "Measure" dropdown, the user can select a measure that shall be applied to the threat.

![Risk Page Apply Measure Dialog Select Measure](../../assets/image-2023-11-11_12-1-22.png "Risk Page Apply Measure Dialog Select Measure")

The dropdown is structured in the following order:

- **Create Measure:** With the create measure button, the user can choose to create a completely new custom measure. When the user clicks on this button, the "Add Measure" dialog opens, where the user needs to give a name, a description and a (planned) implementation date for the measure. Afterwards the user flow returns to the "Apply Measure" dialog, where the newly created measure is pre-selected.

![Risk Page Apply Measure Dialog Create Measure](../../assets/image-2023-11-11_12-4-46.png "Risk Page Apply Measure Dialog Create Measure")

- **Suggested Measures:** Other measures that have already been applied to the same attack point type / attacker type combination or that were generated from catalogue measures that are applicable for the same attack point type / attacker type combination are suggested first.
- **Catalog Measures:** For each generic threat scenario, the catalog used in the project also contains generic measures which are proposed to the user at this point for the selected threat scenario. As these measures are not yet instantiated, selecting one of them also leads to the "Add Measure" dialog as explained above in "Create Measure" with a pre-filled name.
- **Others:** All other measures that have already been created within the system.

It doesn't make sense to apply a measure to a threat twice, so ThreatSea doesn't allow this. To make this transparent, the measures already applied are listed at the end of the drop-down as greyed out.

After selecting the measure to apply, the user may give a detailed description how the measure impacts the threat. Users can select if the measure influences probability and/or damage values of the threat scenario by ticking the respective checkboxes. Typically measures only influence probability values which only "Influences Probability" is selected by default. The user then can give net probability and/or damage values in a range from 1 to 5 according to the 4x6 scales. Both input fields for these values show the current gross probability and damage values of the risk greyed out and in the label. The actual value or values have always to be entered, even if there is no change, i.e. the measure has not enough impact to change the rating on the 4x6 scale at least one step.

With the "Sets the threat out of scope", the user can indicate that after the measure has been applied, the threat is no longer in scope of the threat assessment. This feature can be used to indicate a risk transfer, if for example the risk ownership is transferred to a different party. The net risk of the threat becomes 0. Applying such a measure changes the status of a new or in-progress threat to "Finalized"; a threat the user set to "Out of scope" keeps that status. Only applying the measure changes the status: later edits of the measure's impact leave it as it is, so a threat the user has set back to "In progress" stays in progress.

### Unapplying a measure from a risk

When a risk is selected, users can unapply a measure from a risk with the <img src="../assets/images_2_.png" alt="Measures Page Delete Icon" style="height:1em; width:auto; vertical-align:middle;"> in the row of the respective measure assignment. This does not delete the measure from the "Measures" view but only removes the assignment from the risk.

## Report

In the report view, the user can generate PDF and excel reports for the risk and threat assessment and change the settings for these reports. With these settings, a report can be generated by clicking on "Create PDF Document". After the report has been generated successfully, it can be downloaded or displayed in the browser.

![Report Page View](../../assets/image-2024-7-30_13-30-3.png "Report Page View")

### Page Settings

The "Page Settings" panel provides the user with the possibility to select which of the following content should be included or excluded in the report via the respective toggle switches.

- **Show Cover Page:** A cover page with the name of the project and the creation date of the report
- **Show Table of Contents:** Table of contents for the report sections
- **Show Method Explanation:** A short explanation of the 4x6 methodology
- **Show Matrix Page:** At least gross and net risk matrices for the whole threat model. With the "Risk Matrix for Milestones" switches, matrices for the different points in the timeline can be added to this section
- **Show Component Page:** A list of all system components together with their descriptions. Each threat in the threat details links to the component it affects on this page
- **Show Asset Page:** A list of all analyzed assets together with their description and their protection need
- **Show Measures Page:** A list of all (planned) measures together with their descriptions, their (planned) implementation date and the threats to which they are applied
- **Show List of Threats:** A list overview of all threats, grouped by their generic threats, and the component to which they apply, color-coded according to their gross or net risk value. This behaviour can be changed in the "Sort (Threats)" section. The list of threats also serves as a table of contents for the threat details.
- **Show Threats Page:** Details for all single threats, including the following information.
  - Name of threat
  - Protection goals that are impacted by the threat scenario
  - Component affected by the threat scenario
  - Attacker type involved in the threat scenario
  - Attack point type affected by the threat scenario
  - Assets impacted by the threat scenario
  - Measures implemented or planned to mitigate the risk associated to the threat scenario
  - Gross and net risk values together with probability and damage
  - Detailed description of the threat scenario
  - For out-of-scope threats, the label "Out of scope" or "Out of scope by measure" instead of a net risk
- **System Image on separate page:** The switch allows the user to create a dedicated page within the report for the system image. When deactivated, the system image is integrated into the cover page.

### Risk Matrices for Milestones

For each milestone in the measure timeline, the user can create a dedicated risk matrix as part of the "Matrix Page" within the report.

### Scheduled Measures

If the user would like the report to be restricted to a specific timeframe, they can give a timeframe for the measures that shall be considered for the report generation.

### Language

The user can generate the report in English or German language.

### Sort (Threats)

With the "Sort (Threats)" settings, the user can decide if the list of threats shall be sorted according to gross or net risk values in ascending or descending order.

### Export as Excel

With the <img src="../assets/download-1459070_960_720.png" alt="Report Page Download Icon" style="height:1em; width:auto; vertical-align:middle;"> button, the user can download an excel export of the project including tabular representations of the assets, threats, measures and measure impacts (i.e., the impact relations between risks and measures) included in the threat model. The layout of this export cannot be changed by other settings.

## (Project) Members

In the members view, the user can change the access and role settings for the project. For each project member name, email address and the project role are displayed. The user can then sort all project members according to this data in ascending or descending order. The user can also search for a specific project member. With the tiles "Owner", "Editor" and "Viewer" in the top row, the user can filter for project members with the respective role.

![Members Page View](../../assets/image-2024-7-30_13-41-52.png "Members Page View")

### Project roles

For each project, three different roles can be assigned to users.

- **Viewer:** Viewers have basic read access to projects. They cannot edit any details and also cannot export or delete projects. Additionally, the "Members" view is completely disabled for viewers.
- **Editor:** Editors have read and write access to all project details except the project members to which they only have read access. They cannot export or delete projects.
- **Owner:** Owners have full access to projects including project export and deletion. They are also allowed to add new members or edit member roles.

### Adding a member

Project owners can add members to their project with the "Add Member" button above the list.

![Members Page Add Member Button](../../assets/image-2024-7-30_13-42-42.png "Members Page Add Member Button")

In the "Add Member" dialog they can either select a user from the list or search for a specific user. Note that **only users that already logged into ThreatSea before can be selected**. In the "Role" dropdown the role for the new project member can be selected.

![Members Page Add Member Dialog](../../assets/image-2024-7-30_13-45-9.png "Members Page Add Member Dialog")

### Editing a member

Project owners can edit member assignments by clicking on the row with the respective member assignment. They can also edit their own project role to viewer or editor, if at least another owner for the project exists.

![Members Page Edit Member Dialog](../../assets/image-2024-7-30_13-46-29.png "Members Page Edit Member Dialog")

### Deleting a member

Project owners can remove project members with the <img src="../assets/images_2_.png" alt="Members Page Delete Icon" style="height:1em; width:auto; vertical-align:middle;"> in the row of the respective member assignment.

## Catalogs view

After switching to the catalog view, a user can see an overview of all catalogs to which they have access to. They can sort these catalogs according to name or creation date in ascending or descending order or search for specific catalogs. For catalogs to which they have owner access, the <img src="../assets/image-2023-11-10_23-40-55.png" alt="Members Page Edit Icon" style="height:1em; width:auto; vertical-align:middle;"> and <img src="../assets/images_2_.png" alt="Members Page Delete Icon" style="height:1em; width:auto; vertical-align:middle;"> are shown. By clicking on a catalog entry, users can open the respective catalog.

![Catalogs Tab View](../../assets/image-2024-7-30_14-26-59.png "Catalogs Tab View")

### Create catalog

With the + button right to the search pane, users can create new catalogs.

![Catalogs Page Add Catalog Dialog](../../assets/image-2024-7-30_14-27-38.png "Catalogs Page Add Catalog Dialog")

They need to provide a name for the catalog and to choose a language (English or German) for the catalog. By default, a new catalog is pre-filled with a generic 4x6 matrix (in the selected language) as used within the plain 4x6 methodology.

### Edit catalog

With the <img src="../assets/image-2023-11-10_23-40-55.png" alt="Catalogs Page Edit Catalog Icon" style="height:1em; width:auto; vertical-align:middle;"> button, catalog owners can edit the name of their catalogs.

![Catalogs Page Edit Catalog Dialog](../../assets/image-2024-7-30_14-28-35.png "Catalogs Page Edit Catalog Dialog")

### Delete catalog

With the <img src="../assets/images_2_.png" alt="Catalogs Page Delete Catalog Icon" style="height:1em; width:auto; vertical-align:middle;"> button, catalog owners can delete their catalogs.

![Catalogs Page Delete Catalog Confirmation](../../assets/image-2024-7-30_14-29-9.png "Catalogs Page Delete Catalog Confirmation")

## Catalogs

Each catalog is a representation of a 4x6 matrix in ThreatSea and is used by projects to generate proposed threats ("catalog threats") and measures ("catalog measures") for specific attacker type / attack point type combinations. The main view for catalogs lists the catalog threats on the left side and the catalog measures on the right side. Users can sort both lists according to name or creation date in ascending or descending order and search for specific catalog threats or catalog measures. With the two rows in the top, users can filter for all catalog threats and measures that apply to a specific attacker type and/or a specific attack point type.

Catalog pages provide two views, reachable via the navigation in the top-right of the header bar: the "Catalog Editor" (the threats-and-measures view described here) and the "Members" view. The name of the current catalog is shown in the header bar.

![Catalogs Page View](../../assets/image-2024-7-30_14-30-7.png "Catalogs Page View")

Editing catalog threats and measures will impact all projects that use these catalogs and should only be done by experts.

Known Issue:

- Currently, the import (<img src="../assets/avbfe351f753bcaa24ae2.png" alt="Catalogs Page Import Icon" style="height:1em; width:auto; vertical-align:middle;">) and export (<img src="../assets/download-1459070_960_720.png" alt="Catalogs Page Export Icon" style="height:1em; width:auto; vertical-align:middle;">) buttons have no functionality and will be disabled completely in a future update.

### Creating a catalog threat

Catalog editors and owners can add new catalog threats to the catalog with the + button.

![Catalogs Page Add Threats Button](../../assets/image-2024-7-30_14-33-18.png "Catalogs Page Add Threats Button")

In the following "Add Threat" dialog, the user can give the following information for the catalog threat, which will be used as default information for the threat lists generated in all projects that use the specific catalog.

- **Name:** Name of the catalog threat
- **Description:** Description of the catalog threat
- **Attacker:** Attacker type(s) for which the catalog threat is applicable. More than one entry in the dropdown list can be selected. Note that selecting multiple attacker types will generate multiple catalog threats in the list, one for each selected attacker type.
- **Points of Attack:** Attack point type(s) for which the catalog threat is applicable. More than one entry in the dropdown list can be selected. Note that selecting multiple attack point types will generate multiple catalog threats in the list, one for each selected attack point type.
- **Probability:** Default (gross) probability value of the risk related to the threat.

With the toggle switches for **Confidentiality, Integrity** and **Availability** the user is able to indicate that the catalog threat only applies to specific protection goals. ThreatSea considers the protection goals for the impact calculation for risks in specific projects.

![Catalogs Page Add Threat Dialog](../../assets/image-2024-7-30_14-36-26.png "Catalogs Page Add Threat Dialog")

### Editing a catalog threat

Catalog editors and owners can edit catalog threats by clicking on the respective threat entry within the list.

![Catalogs Page Selected Threat](../../assets/image-2024-7-30_14-39-33.png "Catalogs Page Selected Threat")

In the following "Edit Threat" dialog, the user can edit the following information for the catalog threat, which will be used as default information for the threat lists generated in all projects that use the specific catalog.

- **Name:** Name of the catalog threat
- **Description:** Description of the catalog threat
- **Attacker:** Attacker type(s) for which the catalog threat is applicable. In contrast to creating a catalog threat, only one option can be selected as the positioning of an already existing catalog threat within the 4x6 matrix is fixed.
- **Points of Attack:** Attack point type(s) for which the catalog threat is applicable. In contrast to creating a catalog threat, only one option can be selected as the positioning of an already existing catalog threat within the 4x6 matrix is fixed.
- **Probability:** Default (gross) probability value of the risk related to the threat.

With the toggle switches for **Confidentiality, Integrity** and **Availability** the user is able to indicate that the catalog threat only applies to specific protection goals. ThreatSea considers the protection goals for the impact calculation for risks in specific projects.

![Catalogs Page Edit Threat Dialog](../../assets/image-2024-7-30_14-40-12.png "Catalogs Page Edit Threat Dialog")

### Deleting a catalog threat

Catalog editors and owners can delete catalog threats by clicking on the <img src="../assets/images_2_.png" alt="Catalogs Page Delete Threat Icon" style="height:1em; width:auto; vertical-align:middle;"> button for the corresponding threat entry within the list and subsequently confirming the deletion in a safety dialog.

![Catalogs Page Delete Threat Button](../../assets/image-2024-7-30_14-40-46.png "Catalogs Page Delete Threat Button")

### Creating a catalog measure

Catalog editors and owners can add new catalog measures to the catalog with the + button.

![Catalogs Page Add Measure Button](../../assets/image-2024-7-30_14-41-24.png "Catalogs Page Add Measure Button")

In the following "Add Measure" dialog, the user can give the following information for the catalog measure, which will proposed in all projects that use the catalog as measure for all threats at the same attacker type / attack point type combination as specified in the catalog measure.

- **Name:** Name of the catalog measure
- **Description:** Description of the catalog measure
- **Attacker:** Attacker type(s) for which the catalog measure is applicable. More than one entry in the dropdown list can be selected. Note that selecting multiple attacker types will generate multiple catalog measures in the list, one for each selected attacker type.
- **Points of Attack:** Attack point type(s) for which the catalog measure is applicable. More than one entry in the dropdown list can be selected. Note that selecting multiple attack point types will generate multiple catalog measures in the list, one for each selected attack point type.

Known Issue

- Currently, the "Probability" field in the "Add Measure" dialog and the Confidantiality, Integrity, Availability toggle switches have no effect and should not be used. In the future they might be removed completely

![Catalogs Page Add Measure Dialog](../../assets/image-2024-7-30_14-44-37.png "Catalogs Page Add Measure Dialog")

### Editing a catalog measure

Catalog editors and owners can edit catalog measures by clicking on the respective measure entry within the list.

![Catalogs Page Selected Measure](../../assets/image-2024-7-30_14-45-13.png "Catalogs Page Selected Measure")

In the following "Edit Measure" dialog, the user can give the following information for the catalog measure, which will proposed in all projects that use the catalog as measure for all threats at the same attacker type / attack point type combination as specified in the catalog measure.

- **Name:** Name of the catalog measure
- **Description:** Description of the catalog measure
- **Attacker:** Attacker type(s) for which the catalog measure is applicable. More than one entry in the dropdown list can be selected. Note that selecting multiple attacker types will generate multiple catalog measures in the list, one for each selected attacker type.
- **Points of Attack:** Attack point type(s) for which the catalog measure is applicable. More than one entry in the dropdown list can be selected. Note that selecting multiple attack point types will generate multiple catalog measures in the list, one for each selected attack point type.

Known Issue

- Currently, the "Probability" field in the "Edit Measure" dialog and the Confidantiality, Integrity, Availability toggle switches have no effect and should not be used. In the future they might be removed completely.

![Catalogs Page Edit Measure Dialog](../../assets/image-2024-7-30_14-45-49.png "Catalogs Page Edit Measure Dialog")

### Deleting a catalog measure

Catalog editors and owners can delete catalog measures by clicking on the <img src="../assets/images_2_.png" alt="Catalogs Page Delete Measure Icon" style="height:1em; width:auto; vertical-align:middle;"> button for the corresponding measure entry within the list and subsequently confirming the deletion in a safety dialog.

![Catalogs Page Delete Measure Button](../../assets/image-2024-7-30_14-46-32.png "Catalogs Page Delete Measure Button")

![Catalogs Page Delete Measure Confirmation](../../assets/image-2024-7-30_14-46-56.png "Catalogs Page Delete Measure Confirmation")

## (Catalog) Members

In the members view, the user can change the access and role settings for the catalog. For each catalog member name, email address and the catalog role are displayed. The user can then sort all catalog members according to this data in ascending or descending order. The user can also search for a specific catalog member. With the tiles "Owner", "Editor" and "Viewer" in the top row, the user can filter for catalog members with the respective role.

![Catalog Members Page View](../../assets/image-2024-7-30_14-52-3.png "Catalog Members Page View")

### Catalog Roles

For each catalog, three different roles can be assigned to users.

- **Viewer:** Viewers have basic read access to catalogs. Consequently they can use the catalog for their projects. They cannot edit details within the catalog.
- **Editor:** Editors have read and write access to all catalog details except the catalog members. They also cannot delete the catalog.
- **Owner:** Owners have full access to catalogs including catalog deletion. They are also allowed to add new members or edit member roles.

### Adding a member

Catalog owners can add catalog members to their project with the + button.

![Catalog Members Page Add Member Button](../../assets/image-2024-7-30_14-52-44.png "Catalog Members Page Add Member Button")

In the "Add Member" dialog they can either select a user from the list or search for a specific user. Note that only users that already logged into ThreatSea before can be selected. In the "Role" dropdown the role for the new catalog member can be selected.

![Catalog Members Page Add Member Dialog](../../assets/image-2024-7-30_13-45-9.png "Catalog Members Page Add Member Dialog")

### Editing a member

Catalog owners can edit member assignments by clicking on the row with the respective member assignment. They can also edit their own catalog role to viewer or editor, if at least another owner for the catalog exists.

![Catalog Members Page Edit Member Dialog](../../assets/image-2024-7-30_13-46-29.png "Catalog Members Page Edit Member Dialog")

### Deleting a member

Catalog owners can remove catalog members with the <img src="../assets/image-2023-11-10_23-40-55.png" alt="Catalog Members Page Delete Icon" style="height:1em; width:auto; vertical-align:middle;"> in the row of the respective member assignment.

## Errors

In case some operation cannot be completed, ThreatSea shows a popup in red for a short amount of time, sometimes giving more details about the error and stating an error ID. The latter can be copied and forwarded to operations staff to help analyze the problem in case it persists.
