OUR LITTLE WORLD — PRIVATE PRAYER ROOM

FILES
- Faitha&Pryars.html : prayer room page
- faith-room.css     : visual design
- faith-room.js      : sign-in, posts, comments, bell, realtime refresh
- supabase.js        : Supabase connection (add your publishable key)
- prayer-room-setup.sql : database setup and notification triggers

IMPORTANT EXISTING PROJECT DETAILS
This starter is configured for the existing prayer-room Supabase project:
https://duqdyxkgnssfkztwfxse.supabase.co

It reuses existing tables:
faith_entries:
  id, created_by, author_name, title, content, entry_type, verse_reference, created_at

faith_comments:
  id, post_id, created_by, author_name, content, created_at

BEFORE OPENING THE PAGE
1. Keep a backup of your current project files and database.
2. In supabase.js, paste the project's Supabase PUBLISHABLE key.
   Never paste a service_role or secret key into browser code.
3. In Supabase Authentication > Users, create/confirm both accounts.
4. Copy both users' UUIDs.
5. Open prayer-room-setup.sql. Replace:
   PASTE_FIRST_USER_UUID_HERE
   PASTE_SECOND_USER_UUID_HERE
   with the two real UUIDs.
6. Run the completed SQL script in Supabase SQL Editor.
7. Put these files in the same folder as your existing supabase.js OR adjust
   the import path in faith-room.js if supabase.js is in the parent folder.
8. Serve the site through a local web server or your website host. ES modules
   generally do not work when opening the HTML directly as file://.
9. Open Faitha&Pryars.html and sign in with one of the two approved accounts.

AUTHENTICATION
- Both users need their own Supabase Auth account.
- If email confirmation is enabled, confirm the account before signing in.
- This page does not create accounts for you automatically beyond the Supabase
  sign-up form; Supabase email settings still apply.

PRIVACY
- The SQL adds an approved-members table and restrictive RLS policies for the
  existing prayer entries and comments.
- Only the two UUIDs inserted into prayer_room_members should be able to read
  the prayer wall.
- Do not leave any other broad access route in Storage or other tables if you
  later add private photo attachments.
- The browser key is publishable by design; database security must come from
  Supabase RLS, not from hiding the key.

NOTIFICATIONS
- Database triggers create one notification for the other approved member
  when a prayer entry or comment is added.
- The bell shows unread count and notification history.
- Realtime requires the three tables to be in the supabase_realtime publication.
- Browser push notifications are not fully configured in this starter. The
  in-page bell works while the page is open. True notifications when the
  browser is closed require a service worker, push subscription, and a secure
  server-side sender (for example, an Edge Function).

NOTE
The setup SQL assumes faith_entries.id and faith_comments.id are BIGINT, and
that faith_comments.post_id references faith_entries.id, matching the schema
used in the earlier prayer-room setup. If your actual column types differ,
adjust the notification foreign-key column types before running the SQL.
