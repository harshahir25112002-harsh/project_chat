# Project Chat for ERPNext (Frappe v15 / v16)

Private projects, private tasks and a real-time chat room for every project.

## What it does

| | Who can see it |
|---|---|
| **Project** | Users in the project's **Users** table, plus the project creator |
| **Task** | Only the users it is **assigned** to, plus the task creator |
| **Project chat** | Only the users in the project's **Users** table. Nobody else even sees the Chat tab. |
| **Everything**: all projects, tasks and **all chats**, can **send in any chat** and delete any message | **Administrator** and every **System Manager** (marked "Admin" in chats they are not a member of) |
| All projects & tasks (not chats) | "Full Access Roles" in Project Chat Settings (default: System Manager, Projects Manager). Clear that field if only Administrator should see everything. |

* Assign a **Project** or a **Task** to someone and they are **added to the Project automatically**.
* **@mentions** like WhatsApp: type `@` (or click the **@** button) to pick a project member, or `@all`
  for everyone. The mentioned person sees the message highlighted, gets a popup, an **@** badge on the chat
  and an entry in the ERPNext notification bell (and an email, if their Notification Settings allow it).
* **ERPNext notification bell 🔔**, which works for offline users too:
  * every new message goes to the bell of the other project members, grouped per project
    ("Rahul in ERP: … (3 new messages)")
  * @mentions get their own "X mentioned you in ERP" entry (plus email, per Notification Settings)
  * clicking an entry opens that project's chat; reading the chat marks its entries as read
  * needs the bench **background worker** running (it is in a normal production setup)
  * turn off "Notification bell for every new message" in Project Chat Settings to keep only @mentions
  * no Windows/browser desktop pop-ups. A small in-app pop-up can be switched on with
    "Also show a pop-up for new chat messages" (off by default)
* **Attachments of any type**: PDF, Excel (xls/xlsx/csv), Word, PowerPoint, images (jpg/png/…),
  video, audio, zip and more. You can send several at once, drag & drop them onto the chat or paste them,
  and you see an upload progress bar. Files are stored as **private** files, so only people who can open the
  project can download them.
  * Max file size comes from Frappe (`max_file_size`). To raise it to 50 MB, run
    `bench --site yoursite.com set-config max_file_size 52428800`
  * If **System Settings → Allowed File Extensions** is filled in, only those types can be uploaded.
    Leave it empty to allow all types.
* Live chat, with no page refresh: time stamps, date separators, read receipts (✓ / ✓✓),
  "is typing…", unread badges, file and image sharing, delete own message,
  popup and desktop notifications, dark mode, mobile layout.
* **Task → Completed By** lists only the members of the task's project (and saving checks it).
  **Completed On** is a date you fill in yourself.
* Automatic chat notes: "X joined the project", "📌 Task assigned to Y", "✅ Task completed".

## Where to find it

* **/app/project-chat**: the full chat screen (all your project chats on the left).
* **Project form → Chat tab**: the chat for that project.
* **Open Chat** button on the Project form and **Project Chat** button on the Task form.

## Install

Copy this `project_chat` folder to your server's `frappe-bench/apps/` folder
(or push it to a Git repo and use `bench get-app <repo-url>`), then:

```bash
cd ~/frappe-bench
./env/bin/pip install -e apps/project_chat      # skip if you used bench get-app
grep -qx project_chat sites/apps.txt || echo project_chat >> sites/apps.txt   # skip if you used bench get-app
bench --site yoursite.com install-app project_chat
bench build --app project_chat
bench --site yoursite.com clear-cache
bench restart
```

Real-time needs the socket.io process running (it is, in a normal bench setup:
`bench start` in development, supervisor in production). If it is down, the chat
falls back to checking for new messages every 15 seconds.

## One-time setup

1. Give every team member the **Projects User** role.
2. In **Role Permissions Manager**, make sure that **Projects User** has:
   * **Project**: Level 0 Read (Write if they should edit projects), Level 1 Read
     (added by the installer)
   * **Task**: Read, Write, Create
3. Remove any old **User Permission** records you made for Project. They are not needed now.
4. Optional: **Project Chat Settings**:
   * *Full Access Roles*: who sees everything
   * *Project members can see all tasks of their projects*: off = users see only their own tasks
   * *Auto-add task assignee to the project*: on by default
   * *Full Access Roles can read project chats*: off = chats are 100% private to members
   * *Also show a pop-up for new chat messages*: off = notifications only in the bell 🔔

## Daily use

1. Create a Project.
2. Create Tasks in it and **Assign** each one to a user. The user joins the project automatically.
   You can also add users to the project's **Users** table directly.
3. Users see only their projects and tasks and chat in the project's chat.
