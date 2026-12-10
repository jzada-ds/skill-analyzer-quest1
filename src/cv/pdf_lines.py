import sys, json, pymupdf as fitz

# Lines of a PDF: page, top y (of the text bbox), x, text, in reading order
doc = fitz.open(sys.argv[1])
out = []
for pno, page in enumerate(doc, 1):
    for block in page.get_text("dict")["blocks"]:
        for line in block.get("lines", []):
            text = "".join(s["text"] for s in line["spans"]).strip()
            if not text:
                continue
            out.append({"page": pno, "y": round(line["bbox"][1], 2), "x": round(line["bbox"][0], 2),
                        "x1": round(line["bbox"][2], 2), "text": text})
out.sort(key=lambda l: (l["page"], l["y"], l["x"]))
json.dump(out, sys.stdout, ensure_ascii=False)
