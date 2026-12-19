from pathlib import Path

root = Path(SPECPATH).resolve().parents[1]
frontend = root / "frontend" / "dist"
if not (frontend / "index.html").is_file():
    raise SystemExit("Compile the LeadFlow frontend before packaging.")

analysis = Analysis(
    [str(Path(SPECPATH) / "entry.py")],
    pathex=[str(root)],
    binaries=[],
    datas=[
        *((str(root / "whatsapp-connector" / name), "whatsapp-connector") for name in ("index.cjs","test.cjs","package.json","package-lock.json","instalar.cmd")),
        (str(frontend), "frontend/dist"),
        (str(root / "leadflow_agent" / "autopilot" / "SKILL.md"), "leadflow_agent/autopilot"),
        (str(root / "leadflow_agent" / "autopilot" / "PRODUCTION_SKILL.md"), "leadflow_agent/autopilot"),
        (str(root / "leadflow_agent" / "autopilot" / "references"), "leadflow_agent/autopilot/references"),
        (str(root / "leadflow_agent" / "autopilot" / "QUALITY_SKILL.md"), "leadflow_agent/autopilot"),
        (str(root / "leadflow_agent" / "autopilot" / "assets"), "leadflow_agent/autopilot/assets"),
        (str(root / "leadflow_agent" / "autopilot" / "AGENT_SKILLS.md"), "leadflow_agent/autopilot"),
    ],
    hiddenimports=[
        "uvicorn.lifespan.on", "uvicorn.loops.auto", "uvicorn.loops.asyncio",
        "uvicorn.protocols.http.auto", "uvicorn.protocols.http.h11_impl",
        "uvicorn.protocols.websockets.auto",
    ],
    excludes=["playwright", "tkinter"],
)
module_archive = PYZ(analysis.pure)
executable = EXE(
    module_archive,
    analysis.scripts,
    [],
    exclude_binaries=True,
    name="LeadFlow",
    console=True,
    strip=False,
    upx=False,
)
portable = COLLECT(
    executable,
    analysis.binaries,
    analysis.datas,
    strip=False,
    upx=False,
    name="LeadFlow",
)
