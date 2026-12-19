"""Stage only the training program and metadata in a private Kaggle script."""
import json
from pathlib import Path
import subprocess
import tempfile

root = Path(__file__).parent
metadata = {
    "id": "dagmyibabe/openee-ai-controller", "title": "OpenEE AI Controller",
    "code_file": "kernel.py", "language": "python", "kernel_type": "script",
    "is_private": True, "enable_gpu": True, "enable_internet": True,
    "dataset_sources": [], "competition_sources": [], "kernel_sources": [],
}
with tempfile.TemporaryDirectory() as d:
    program = "KERNEL = True\nVOCAB = " + (root / "vocabulary.json").read_text()
    program += "\n" + (root / "dataset.py").read_text()
    program += "\n" + (root / "train.py").read_text().replace("# MODEL", (root / "model.py").read_text())
    compile(program, "kernel.py", "exec")
    (Path(d) / "kernel.py").write_text(program)
    (Path(d) / "kernel-metadata.json").write_text(json.dumps(metadata))
    subprocess.run(["kaggle", "kernels", "push", "-p", d, "--accelerator", "NvidiaTeslaT4"], check=True)
