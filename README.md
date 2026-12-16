# Mobile App Ruta

[![TypeScript](https://img.shields.io/badge/TypeScript-5.6-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React Native](https://img.shields.io/badge/React_Native-0.81-61DAFB?style=flat-square&logo=react&logoColor=black)](https://reactnative.dev/)
[![Expo](https://img.shields.io/badge/Expo-54-000020?style=flat-square&logo=expo&logoColor=white)](https://expo.dev/)

A mobile application that records GPS and motion sensor data during trips for a citizen science mobility study.

---

## Why

Mobility research needs real trip data. This app lets volunteers collect it anonymously from their phones.

## What

- Record GPS, accelerometer, gyroscope and magnetometer data
- Show a summary after each trip
- Upload trip data to Supabase

---

## How

### Prerequisites

- Node.js 20+
- npm or yarn
- Android Studio (for Android development)

### Installation

```bash
# Install project dependencies
npm install
```

### Run

```bash
# Start the development server
npm run start
# or
npx expo start
```

### Development

```bash
# Run on Android
npx expo run:android

# Run on iOS
npx expo run:ios

# Check project health
npx expo doctor
```

### Build

```bash
# Install EAS CLI
npm install -g eas-cli

# Build APK (preview)
eas build -p android --profile preview

# Build AAB (production/play store)
eas build -p android --profile production

# List builds
eas build:list
```

---

## Tech Stack

| Technology | Version |
|------------|---------|
| Expo | 54 |
| React Native | 0.81 |
| TypeScript | 5.6 |
| Node.js | 20+ |

---

## License

[MPL 2.0](./LICENSE)
