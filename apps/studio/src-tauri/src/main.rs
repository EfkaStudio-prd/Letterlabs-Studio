// LetterLabs Studio — Tauri shell (dev: frontend Vite di :5173,
// prod: bundle statis dari dist/). jendela aplikasi desktop.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    letterlabs_studio_lib::run();
}
