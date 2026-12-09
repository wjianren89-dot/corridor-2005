from pathlib import Path
from docx import Document
from docx.oxml.ns import qn

root = Path(__file__).resolve().parents[1]
source = root / 'outputs' / 'WebGL三维家居软装系统_需求分析与开发方案.docx'
target = root / 'outputs' / 'WebGL三维家居软装系统_设计思路实现方案与计划日程表.docx'
doc = Document(source)
keep = False
title_count = 0
for child in list(doc.element.body):
    if child.tag == qn('w:sectPr'):
        continue
    text = ''.join(child.itertext()) if False else ''.join(child.xpath('.//w:t/text()'))
    style = child.find('w:pPr/w:pStyle', child.nsmap) if child.tag == qn('w:p') else None
    style_id = style.get(qn('w:val')) if style is not None else None
    if style_id in ('Title', 'Subtitle') and title_count < 2:
        title_count += 1
        continue
    if style_id == 'Heading1':
        keep = text in ['4 程序设计思路', '5 具体实现方案', '7 开发计划日程表']
    if not keep:
        doc.element.body.remove(child)

for para in list(doc.paragraphs):
    if para._p.xpath('.//w:br[@w:type="page"]'):
        para._p.getparent().remove(para._p)

for para in doc.paragraphs:
    if para.style.name == 'Subtitle':
        para.text = '设计思路 实现方案与实现计划日程表'
    elif para.style.name.startswith('Heading'):
        old = para.text
        prefix, _, rest = old.partition(' ')
        first, dot, suffix = prefix.partition('.')
        mapping = {'4': '1', '5': '2', '7': '3'}
        if first in mapping:
            para.text = mapping[first] + (dot + suffix if dot else '') + ' ' + rest
        if para.text == '1 程序设计思路':
            para.text = '1 设计思路'
        elif para.text == '2 具体实现方案':
            para.text = '2 实现方案'
        elif para.text == '3 开发计划日程表':
            para.text = '3 实现计划日程表'
        if para.style.name == 'Heading 1' and not para.text.startswith('1 '):
            para.paragraph_format.page_break_before = True
    elif '提交程序、源码、分析报告及测试记录' in para.text:
        para.text = para.text.replace('分析报告', '开发说明')

for t in doc.tables:
    for row in t.rows:
        for cell in row.cells:
            for para in cell.paragraphs:
                if '分析报告' in para.text:
                    for run in para.runs:
                        run.text = run.text.replace('分析报告', '开发说明')

doc.core_properties.title = 'WebGL三维家居软装系统设计思路实现方案与实现计划日程表'
doc.core_properties.subject = '计算机图形学课程程序开发方案'
doc.save(target)

check = Document(target)
headings = [p.text for p in check.paragraphs if p.style.name == 'Heading 1']
assert headings == ['1 设计思路', '2 实现方案', '3 实现计划日程表'], headings
assert len(check.tables) == 2
text = '\n'.join(p.text for p in check.paragraphs)
assert not any(s in text for s in ['需求分析', '可行性评估', '个人基础', '选题依据', '验收要求', '评估结论'])
assert len(check.tables[1].rows) == 7
print(target)
print('Verified headings:', headings)
print('Tables:', len(check.tables), 'Schedule weeks:', len(check.tables[1].rows) - 1)
