// Copyright (c) Microsoft Corporation.
// Licensed under the MIT license.

fn main() -> Result<(), Box<dyn std::error::Error>> {
    println!("cargo:rerun-if-changed=build.rs");
    #[cfg(feature = "aot")]
    {
        let manifest = std::path::PathBuf::from(std::env::var("CARGO_MANIFEST_DIR")?);
        let protocol = manifest.join("../../apps/webui-lightdom/dist/protocol.bin");
        if !protocol.exists() {
            return Err(format!(
                "Missing {}. Run `node todo/runner/build-renderer.mjs webui` before building the AOT server.",
                protocol.display()
            )
            .into());
        }
        webui_codegen_rust::Codegen::from_protocol_file(&protocol)?
            .with_plugin(webui_codegen_rust::CodegenPlugin::WebUI)
            .generate_to_out_dir("webui_aot.rs")?;
    }
    Ok(())
}
