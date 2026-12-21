# TravelConnect 🌍

**Discover People. Share Moments. Connect Everywhere.**

TravelConnect is a privacy-focused, location-aware social discovery mobile application built with React Native and Expo. It helps people discover and connect with others nearby while keeping their exact location private.

## ✨ Features

- **User Authentication** – Account creation, login, and six-digit email OTP verification.
- **Personal Profiles** – Create and customize your profile with a username, bio, avatar, and interests.
- **Nearby Discovery** – Opt in to discover people around you.
- **Location Privacy** – Uses approximate location for nearby discovery instead of exposing exact GPS coordinates.
- **Connection & Messaging** – Connect with people and communicate through one-to-one chat.
- **Interactive Map** – Explore nearby discovery through a map-based interface.
- **Privacy-focused Design** – Nearby discovery is off by default.

## 📸 App Screenshots

![TravelConnect Splash Screen](screenshots/splash.jpg)

### 🔐 Authentication

| Login | Create Account | OTP Verification |
|---|---|---|
| ![Login](screenshots/login.jpg) | ![Create Account](screenshots/createaccount.jpg) | ![OTP Verification](screenshots/otpverification.jpg) |

### 🏠 Home

| Home – Top | Home – My Chapters |
|---|---|
| ![Home Screen 1](screenshots/homescreen1.jpg) | ![Home Screen 2](screenshots/homescreen2.jpg) |

### 🌍 Nearby Discovery

![Geoapify Map](screenshots/map.jpg)

### 👤 Profile

| Profile – Top | Profile – Details |
|---|---|
| ![Profile 1](screenshots/profile1.jpg) | ![Profile 2](screenshots/profile2.jpg) |

### 💬 Messaging

![Messages](screenshots/messages.jpg)

## 🛠️ Tech Stack

| Technology | Purpose |
|---|---|
| React Native | Mobile application development |
| Expo | Development and Android builds |
| TypeScript | Type-safe development |
| Expo Router | Navigation |
| Supabase | Authentication and backend |
| PostgreSQL | Database |
| Supabase Realtime | Real-time messaging |
| Geoapify | Location-related services |
| EAS Build | Android application builds |

## 🚀 Getting Started

### Prerequisites

- Node.js and npm
- VS Code
- Expo Go on an Android device
- A Supabase project

### Installation

1. Clone the repository:

   ```bash
   git clone https://github.com/divyadharshini247/TravelConnect.git
   ```

2. Open the project folder:

   ```bash
   cd TravelConnect
   ```

3. Install dependencies:

   ```bash
   npm install
   ```

4. Create a `.env` file using `.env.example` and add your own project credentials.

5. Start the development server:

   ```bash
   npx expo start
   ```

6. Scan the QR code using Expo Go to run the application on your Android device.

## 🔐 Environment Variables

Configure the following variables in your local `.env` file:

```env
EXPO_PUBLIC_SUPABASE_URL=your_supabase_project_url
EXPO_PUBLIC_SUPABASE_KEY=your_supabase_publishable_key
EXPO_PUBLIC_GEOAPIFY_API_KEY=your_geoapify_api_key
```

**Important:** Never commit your actual `.env` file or expose Supabase service-role keys. Keep private credentials out of client-side environment variables.

## 🗄️ Supabase Configuration

- Configure email/password authentication and email confirmations in Supabase Auth.
- For the six-digit signup verification flow, configure the **Confirm sign up** email template to include `{{ .Token }}`.
- The application uses a `profiles` table for user profile information.
- Configure Row Level Security (RLS) so authenticated users can access and update only their own profile records.
- Configure the `auth/callback` redirect URL if using email-link authentication.

Database migrations are available in the `supabase/migrations` directory.

## 📱 Android Demo

TravelConnect has an Android demo build created using Expo Application Services (EAS).

[Install the latest Android APK](https://expo.dev/accounts/divyadharshini/projects/TravelConnect/builds/a4c07013-ab9f-49f5-844a-0c238b21042e)

## 🧪 Validation

Run TypeScript validation:

```bash
npx tsc --noEmit
```

Run linting if the project has a lint script configured:

```bash
npm run lint
```

## 🔒 Privacy

TravelConnect is designed with privacy in mind. Nearby discovery is opt-in, and the application is intended to share approximate location information rather than users' exact GPS coordinates.

## 👩‍💻 Project Information

**Project:** TravelConnect  
**Platform:** Android mobile application  
**Development:** React Native, Expo, TypeScript and Supabase  
**Status:** Student project / working demo

---

*TravelConnect — Discover people, connect with the world.*
