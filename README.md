<p align="center">
  <img src="public/logo.svg" alt="RackMark logo" width="88" height="88" />
</p>

<h1 align="center">RackMark</h1>

<p align="center">
  Cuaderno de entrenamiento de fuerza, análisis de progresión y seguimiento físico (PWA offline-first y Android nativo).<br />
  <a href="https://rackmark.web.app/?demo=1"><strong>Probar demo interactiva (sin registro)</strong></a> ·
  <a href="https://rackmark.web.app">App en producción</a>
</p>

<p align="center">
  <a href="https://github.com/Victor-Blasco/RackMark/actions/workflows/ci.yml">
    <img src="https://github.com/Victor-Blasco/RackMark/actions/workflows/ci.yml/badge.svg" alt="CI" />
  </a>
</p>

---

## Capturas

<table>
  <tr>
    <td colspan="2" valign="top">
      <strong>Resumen en escritorio</strong> (KPIs, Coach IA y gráficas de progresión)<br /><br />
      <img src="docs/screenshots/demo-home-desktop.png" alt="RackMark Resumen en escritorio" />
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <strong>Constancia, calendario y sesiones recientes</strong><br /><br />
      <img src="docs/screenshots/demo-adherence-desktop.png" alt="RackMark Constancia y calendario de sesiones" />
    </td>
    <td width="50%" valign="top">
      <strong>Cuerpo y composición corporal</strong><br /><br />
      <img src="docs/screenshots/demo-body-desktop.png" alt="RackMark Cuerpo y medidas" />
    </td>
  </tr>
</table>

<table>
  <tr>
    <td width="33%" valign="top" align="center">
      <strong>Entreno en vivo (móvil)</strong><br /><br />
      <img src="docs/screenshots/demo-live-mobile.png" alt="RackMark Entreno en vivo en móvil" width="220" />
    </td>
    <td width="33%" valign="top" align="center">
      <strong>Rutina y progresión (móvil)</strong><br /><br />
      <img src="docs/screenshots/demo-routine-mobile.png" alt="RackMark Rutina en móvil" width="220" />
    </td>
    <td width="33%" valign="top" align="center">
      <strong>Planificador nutricional (móvil)</strong><br /><br />
      <img src="docs/screenshots/demo-calc-mobile.png" alt="RackMark Planificador nutricional en móvil" width="220" />
    </td>
  </tr>
</table>

## Funcionalidades principales

- **Entrenar (`En vivo` y `Registrar hecho`):** registro rápido en gimnasio pensado para usar con una mano en móvil, un ejercicio activo a la vez, ejercicios **isométricos** (series por tiempo con cronómetro en directo) y **unilaterales** (con desglose opcional `Izq / Der`), cronómetro de descanso manual/automático **editable durante la sesión** (con notificación persistente, acciones `-15s` / `+15s` / `Omitir`, soporte Live Updates en Android 16+ y alarma exacta en la app Android), notas por sesión o fijas, resumen al completar y navegación atrás paso a paso en Android nativo y PWA.
- **Análisis de fuerza y progresión:** cálculo de 1RM estimado (Epley), detección automática de récords, progresión o estancamiento, sugerencias de carga y vista unificada de **`Récords`** (PRs recientes con salto y muro de mejores marcas filtrables por periodo y músculo).
- **Volumen semanal efectivo:** reparto por grupo muscular (principal `1`, secundario `0,5`) frente a rangos óptimos según disponibilidad.
- **Constancia y sueño:** calendario mensual, rachas, **registro manual de cardio**, sueño, FC en reposo, Energy Score y pasos diarios con importación de archivos ZIP/CSV de **Samsung Health** y sincronización directa en Android con **Health Connect** (y **Samsung Health Data SDK** opcional).
- **Cuerpo y calculadoras:** evolución de peso con media móvil de 7 días, composición corporal, perímetros, importación/plantilla CSV y planificador calórico/macros (Katch-McArdle).
- **Planificación:** rutinas personalizables (Push/Pull/Leg, Torso/Pierna, Full Body, Weider o propias) con **días de la semana opcionales**, catálogo muscular con filtros avanzados (`En uso`, `Isométricos`, `Unilaterales`, `Sin músculo`), fusión de ejercicios duplicados y fases de entrenamiento.
- **Resumen, idioma y apariencia:** estado contextual del entrenamiento (próxima sesión, entrenado hoy, descanso u objetivo semanal cumplido), interfaz bilingüe (**español / inglés**) y temas **oscuro / claro / sistema**.
- **Coach IA (opcional):** análisis periódico mediante Firebase AI Logic (Gemini) protegido con Firebase App Check.
- **Offline-first + Nube:** persistencia local en IndexedDB con sincronización bidireccional en Cloud Firestore e inicio de sesión con Google (incluyendo Android Credential Manager en nativo).

## Arquitectura

```mermaid
flowchart LR
  UI["Preact Views & Components (lazy-loaded)"] --> Store["Store, Selectors & Actions"]
  Store --> IDB["IndexedDB (offline-first)"]
  Store <--> Sync["Sync Controller"]
  Sync <--> Firestore["Cloud Firestore (por UID)"]
  Store --> Worker["Web Worker (fflate + papaparse)"]
  Store -.-> AI["Firebase AI Logic (Gemini, import dinámico)"]
  Store -.-> Native["Capacitor Bridge (Android: RestTimer, HealthSync, GoogleAuth, AppCheck)"]
```

## Decisiones técnicas

- **Preact + Code Splitting:** vistas secundarias y modales cargados bajo demanda (`preact/compat` `lazy`) para mantener ligero el arranque móvil en gimnasio.
- **Offline-first real:** persistencia local inmediata en IndexedDB con cola de sincronización por cubos mensuales hacia Cloud Firestore y reglas declarativas por `uid`.
- **Importación pesada aislada:** descompresión ZIP y parseo CSV de Samsung Health ejecutados en Web Worker sin bloquear la interfaz.
- **Calidad automatizada:** suite de tests unitarios/integración/A11y con Vitest, tipado estricto (`tsc --noEmit`) y linting con Biome en CI.

## Stack técnico

- **Frontend:** Preact, TypeScript, Tailwind CSS, Chart.js, Phosphor Icons
- **Build y PWA:** Vite, `vite-plugin-pwa` (Workbox)
- **Android nativo:** Capacitor (`@capacitor/core`, `@capacitor/android`), Kotlin, Credential Manager, Health Connect y Samsung Health Data SDK (integración opcional vía `sourceSets`)
- **Datos y nube:** IndexedDB, Web Worker (`fflate` + `papaparse`), Firebase Auth, Cloud Firestore, Firebase App Check y Firebase AI Logic
- **Tests:** Vitest + `@testing-library/preact` + `happy-dom` + `axe-core` + `@firebase/rules-unit-testing`, JUnit (Android)

## Desarrollo local

Requisitos: Node.js 20+ y npm.

```bash
npm install
```

Si quieres habilitar App Check en entorno local, copia `.env.example` a `.env.local` y añade tu clave pública de reCAPTCHA Enterprise:

```bash
cp .env.example .env.local
```

Comandos disponibles:

```bash
npm run dev          # Servidor de desarrollo Vite
npm run lint         # Linter estático (Biome)
npm run test         # Suite de tests (Vitest)
npm run test:rules   # Tests de reglas de Firestore (emulador local)
npm run build        # Comprobación de tipos (tsc --noEmit) + build de producción en dist/
npm run preview      # Previsualización local del build
npm run android:sync # Build web + sincronización con Android (Capacitor)
```

## App Android (Capacitor)

Requisitos adicionales: JDK 21, Android SDK (`compileSdk 37`, `minSdk 26`), `android/app/google-services.json` y `VITE_GOOGLE_WEB_CLIENT_ID` en `.env.local` para Google Sign-In nativo.

El módulo `android/` selecciona automáticamente la implementación de salud en `sourceSets` de `android/app/build.gradle`:

- **Base (sin `.aar`):** compila con `src/samsungStub/java` manteniendo Health Connect, descanso nativo (`RestTimerService`), Credential Manager y App Check (`Debug` / `Play Integrity`).
- **Con Samsung Health Data SDK:** si se coloca el archivo `samsung-health-data-api*.aar` en `android/app/libs/` (excluido de Git), compila con `src/samsung/java` para añadir lectura directa de Samsung Health.

```bash
npm run build
npx cap sync android
./android/gradlew -p android testDebugUnitTest assembleDebug --no-daemon
```

## Despliegue en Firebase Hosting

El proyecto está configurado con multisite en [firebase.json](firebase.json) y [.firebaserc](.firebaserc):

- `rackmark` → `https://rackmark.web.app` (sitio principal de la aplicación)
- `legacy` → `https://gymapp-vbg.web.app` (redirección `301` hacia `https://rackmark.web.app`)

Para compilar y desplegar:

```bash
npm run build
npx firebase-tools deploy --only hosting,firestore:rules
```

> **Nota de autenticación:** tras activar `https://rackmark.web.app`, asegúrate de tener `rackmark.web.app` añadido en **Firebase Console → Authentication → Settings → Authorized domains** para que funcione el inicio de sesión con Google.

## Privacidad

Consulta la política de privacidad en [https://rackmark.web.app/privacidad](https://rackmark.web.app/privacidad).

## Licencia

Distribuido bajo la licencia **Apache 2.0**. Consulta el archivo [LICENSE](LICENSE) para más detalles.
