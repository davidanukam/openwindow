fn main() {
    // The page is compiled into the binary, so a change under app/ui has to rebuild it.
    println!("cargo:rerun-if-changed=../ui");
    // The taskbar icon is icons/icon.ico, compiled into the exe by this script.
    // Cargo relinks only when the script's output changes, so the icon's contents
    // have to show up here. A new .ico alone does not.
    println!("cargo:rerun-if-changed=icons/icon.ico");
    println!(
        "cargo:rustc-env=OPENWINDOW_ICON_STAMP={}",
        icon_stamp("icons/icon.ico")
    );
    tauri_build::build();
}

fn icon_stamp(path: &str) -> String {
    match std::fs::read(path) {
        Ok(bytes) => {
            let mut hash: u64 = 0xcbf29ce484222325;
            for byte in &bytes {
                hash ^= u64::from(*byte);
                hash = hash.wrapping_mul(0x100000001b3);
            }
            format!("{hash:016x}-{}", bytes.len())
        }
        Err(_) => "missing".to_string(),
    }
}
