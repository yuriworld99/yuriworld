"""Genera en el directorio indicado un DOCX mínimo con una frase en negrita."""
import sys
import zipfile
from pathlib import Path

with zipfile.ZipFile(Path(sys.argv[1]) / "test.docx", "w", zipfile.ZIP_DEFLATED) as doc:
    doc.writestr("[Content_Types].xml", "<Types/>")
    doc.writestr("word/document.xml", """<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
    <w:body><w:p><w:r><w:rPr><w:b/></w:rPr><w:t>La carta azul</w:t></w:r></w:p></w:body>
    </w:document>""")
