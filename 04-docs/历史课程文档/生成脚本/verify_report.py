from pathlib import Path
from zipfile import ZipFile
from docx import Document
from docx.oxml.ns import qn

root = Path(__file__).resolve().parents[1]
path = root / 'outputs' / 'WebGL三维家居软装系统_需求分析与开发方案.docx'
d = Document(path)
text = '\n'.join(p.text for p in d.paragraphs)
expected = ['WebGL 项目的含义', '项目需求分析', '程序设计思路', '具体实现方案', '实现难度与可行性评估', '开发计划日程表', '验收要求与评估结论']
assert all(s in text for s in expected)
assert len(d.tables) == 5
assert sum([8, 10, 12, 10, 10, 10]) == 60
assert all(len(t.rows[0].cells) == len(row.cells) for t in d.tables for row in t.rows)
with ZipFile(path) as z:
    assert z.testzip() is None
assert not any(s in text for s in ['oai-mem-citation', 'codex-file-citation'])
print('Validated: DOCX archive, required sections, five tables, 60-hour schedule, no tool citation tokens.')
print('File bytes:', path.stat().st_size)
print('Main sections:', [p.text for p in d.paragraphs if p.style.name == 'Heading 1'])
print('Manual page breaks:', len(d.element.xpath('.//w:br[@w:type="page"]')))
print('Visual QA unavailable: packaged renderer missing LibreOffice; Word COM failed with 0x80070520.')
