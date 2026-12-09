from pathlib import Path
import json
import pypdfium2 as pdfium
from pypdf import PdfReader

root=Path(__file__).parent
qa=root/'graphics-report-render'
pdf_path=qa/'graphics-report-word.pdf'
pdf=pdfium.PdfDocument(pdf_path)
reader=PdfReader(pdf_path)
pages=[]
for i in range(len(pdf)):
    page=pdf[i]
    img=page.render(scale=1.6).to_pil()
    path=qa/f'page-{i+1}.png'
    img.save(path)
    content=reader.pages[i].extract_text()
    (qa/f'page-{i+1}.txt').write_text(content,encoding='utf-8')
    pages.append({'page':i+1,'image':str(path),'text_characters':len(content),
                  'first':content[:120],'last':content[-160:]})
validation_path=root/'graphics-report-validation.json'
validation=json.loads(validation_path.read_text(encoding='utf-8'))
validation.update({'render_engine':'Microsoft Word 16.0 via COM ExportAsFixedFormat',
    'canonical_renderer':'attempted; unavailable because soffice.exe missing',
    'page_count':len(pdf),'rendered_pages':pages})
validation_path.write_text(json.dumps(validation,ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps(pages,ensure_ascii=False,indent=2))
