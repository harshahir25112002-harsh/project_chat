# Project Chat for ERPNext (Frappe v15 / v16)

Private projects, private tasks and a real-time chat room for every project.

## What it does

| | Who can see it |
|---|---|
| **Project** | Users in the project's **Users** table, plus the project creator |
| **Task** | Only the users it is **assigned** to, plus the task creator |
| **Project chat** | Only the users in the project's **Users** table. Nobody else even sees the Chat tab. |
| **Everything** (all projects, tasks **and all chats**) | **Administrator** |
| All projects & tasks (not chats) | "Full Access Roles" in Project Chat Settings (default: System Manager, Projects Manager). Clear that field if only Administrator should see everything. |

* Assign a **Project** or a **Task** to someone and they are **added to the Project automatically**.
* Administrator sees every project's chat on `/app/project-chat` (marked "View only").
* Live chat, with no page refresh: time stamps, date separators, read receipts (✓ / ✓✓),
  "is typing…", unread badges, file and image sharing, delete own message,
  popup and desktop notifications, dark mode, mobile layout.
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

## Daily use

1. Create a Project.
2. Create Tasks in it and **Assign** each one to a user. The user joins the project automatically.
   You can also add users to the project's **Users** table directly.
3. Users see only their projects and tasks and chat in the project's chat.
