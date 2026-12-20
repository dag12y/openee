"""Send only the generator, model and trainer to a separate private Kaggle kernel."""
import json
from pathlib import Path
import subprocess
import tempfile
from circuit_data import ORIGINAL_TOPICS

root = Path(__file__).parent
metadata = {
    "id": "dagmyibabe/openee-circuit-bert", "title": "OpenEE Circuit BERT",
    "code_file": "kernel.py", "language": "python", "kernel_type": "script",
    "is_private": True, "enable_gpu": True, "enable_internet": True,
    "dataset_sources": [], "competition_sources": [], "kernel_sources": [],
}
if __name__ == "__main__":
    program = (root / "train_circuit_encoder.py").read_text()
    # Load the original topics exactly once, before augmentation.
    data = "TOPICS = " + repr(ORIGINAL_TOPICS) + "\n" + (root / "circuit_data.py").read_text()
    program = program.replace("# DATA", data).replace("# MODEL", (root / "circuit_encoder.py").read_text())
    compile(program, "kernel.py", "exec")
    with tempfile.TemporaryDirectory() as d:
        (Path(d) / "kernel.py").write_text(program)
        (Path(d) / "kernel-metadata.json").write_text(json.dumps(metadata))
        subprocess.run(["kaggle", "kernels", "push", "-p", d, "--accelerator", "NvidiaTeslaT4",
                        "--timeout", "3600"], check=True)
