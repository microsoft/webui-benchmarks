// Copyright (c) Microsoft Corporation.
// Licensed under the MIT license.

use anyhow::Result;
use mimalloc::MiMalloc;
use ssr_framework_bench_todo_actix::{run, ServerConfig};

// Same allocator rationale as src/main.rs; the AOT binary differs only in the
// compiled-in Light DOM render functions selected by `--renderer aot`.
#[global_allocator]
static GLOBAL: MiMalloc = MiMalloc;

#[actix_web::main]
async fn main() -> Result<()> {
    run(ServerConfig::from_args(std::env::args().skip(1))?).await
}
