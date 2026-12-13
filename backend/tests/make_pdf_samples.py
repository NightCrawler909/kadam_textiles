"""Generate fictional samples for visual comparison with the reference photograph."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.pdf.gate_pass import render_pdf

output = Path(__file__).resolve().parents[2] / "output" / "pdf"
output.mkdir(parents=True, exist_ok=True)
snapshot = {
    "gp_number": "117",
    "date": "2026-12-13",
    "party_name": "Fictional Sunrise Weaving Mills",
    "company": {
        "name": "Kadam Group of Textiles",
        "address": "Demo Industrial Estate, Sample Road, Demo City 000000",
        "telephone": "000-000-0000",
        "use_logo": True,
    },
    "demo": True,
}
items = [
    {
        "description": "Loom reed assembly, 220 cm (74 count – 1 no., 64 count – 1 no.) and 250 cm reed",
        "quantity": "6",
        "return_type": "Return",
        "remark": "Demo vehicle MH-00 XX-0000",
    },
    {
        "description": "Beam adaptor for scheduled servicing",
        "quantity": "1.125",
        "return_type": "Non-Return",
        "remark": "Fictional sample only",
    },
]
(output / "GatePass_117_2026-12-13.pdf").write_bytes(render_pdf(snapshot, items))
(output / "GatePass_multipage.pdf").write_bytes(
    render_pdf(
        snapshot,
        [
            {
                **items[0],
                "description": f"Item {n+1}: "
                + ("Fictional cotton yarn specification " * 25),
            }
            for n in range(25)
        ],
    )
)
