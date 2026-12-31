# Boulder – Game Tracking & Review Hub

**Boulder** is a full-stack web application where gamers can browse, track, and review video games.  
Built with **Next.js 16**, **React 19**, **TypeScript**, **TailwindCSS**, **MongoDB**, and **JWT authentication**, Boulder lets users manage personal game libraries, write reviews, and explore titles from a centralized database — all in a sleek, responsive interface.

This version of Boulder is a submission to Springboard Software Engineering Bootcamp, and will be updated prior to public launch after more version updates.

---

## Features

- **Secure Auth** – Register, login, logout, and access protected routes via JWT cookies
- **Game Browsing** – Paginated, searchable, and filterable by genre or platform
- **Game Details** – View full game info with genres, platforms, and user reviews
- **Personal Library** – Add or remove games, set statuses (`Owned`, `Wishlisted`, `Not Owned`), and add notes
- **User Profiles** – Public profile pages showing bio, library previews, and reviews
- **Player Browsing** – Search for other players and open their profiles, including from their reviews
- **Reviews** – Create, edit, and view reviews (0 – 10 rating)
- **Account Settings** – Change username, bio, email, or password, hide from the Players page, or delete the account
- **UX Polish** – Framer Motion animations, Tailwind shimmer skeletons, and responsive dark theme

---

## Tech Stack

| Layer             | Technologies                                                                                  |
| ----------------- | --------------------------------------------------------------------------------------------- |
| **Frontend**      | Next.js 16 (App Router), React 19, TypeScript, TailwindCSS, Framer Motion, React Hot Toast, Lucide icons |
| **Backend / API** | Next.js API Routes, Mongoose, MongoDB Atlas, JWT Auth, bcryptjs, Zod validation               |
| **Utilities**     | `apiRequest`, `verifyUser`, `toastAction`, `invalidId`                                        |
| **Testing / Dev** | Jest, Supertest, React Testing Library, MSW, ESLint                                            |

---

## Core Models

| Model        | Description                                          |
| ------------ | ---------------------------------------------------- |
| **User**     | username, email, password, bio                       |
| **Game**     | title, summary, genres, platforms, release date      |
| **UserGame** | user-specific status & notes                         |
| **Review**   | linked to both user & game, includes rating (0 – 10) |
