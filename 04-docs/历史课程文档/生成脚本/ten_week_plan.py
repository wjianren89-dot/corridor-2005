from pathlib import Path
from zipfile import ZipFile
from docx import Document
from docx.shared import Cm, Pt
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT, WD_CELL_VERTICAL_ALIGNMENT
from docx.oxml import OxmlElement
from docx.oxml.ns import qn

root = Path(__file__).resolve().parents[1]
source = root / 'outputs' / 'WebGL三维家居软装系统_设计思路实现方案与计划日程表.docx'
target = root / 'outputs' / 'WebGL三维家居软装系统_开发方案与十周详细日程表.docx'
doc = Document(source)
anchor = next(p for p in doc.paragraphs if p.text == '3 实现计划日程表')
body = doc.element.body
active = False
for node in list(body):
    if node is anchor._p:
        active = True
        continue
    if active and node.tag != qn('w:sectPr'):
        body.remove(node)

def para(text):
    p = doc.add_paragraph(text)
    p.paragraph_format.widow_control = True
    return p

doc.add_paragraph('3.1 周期与投入安排', 'Heading 2')
para('项目开发周期调整为十周，共 70 个日历日，按单人课余开发安排，预计投入约 80 小时，每周约 6—10 小时。第 1 天为实际启动日，各周均按第 1—2 天、第 3—5 天、第 6—7 天划分任务，可根据课表安排具体工作时段，不要求每日全日投入。工时为计划估算，可根据实际完成情况调整。')
para('开发采用逐步完成的方式：先验证开发环境和场景，再完成家具资源与交互，随后加入材质、光照和方案存储，最后集中测试与交付。前两周安排必要的技术熟悉和小型练习；若基础学习耗时超过预期，应减少模型细节与选做功能，优先保留完整的核心操作流程。')
doc.add_paragraph('3.2 十周详细开发日程', 'Heading 2')

weeks = [
('开发准备与技术熟悉', 6,
 '第 1—2 天：确定单房间范围、操作流程和界面草图，列出基础功能。\n第 3—5 天：配置 Vite 与 Three.js，熟悉模块加载、坐标和渲染循环，完成立方体演示。\n第 6—7 天：检查启动方式，锁定依赖版本，记录运行步骤。',
 '形成界面草图、功能清单及可运行的基础示例；在本地服务中启动后能看到模型，控制台无阻断性错误。'),
('房间场景与视角控制', 8,
 '第 1—2 天：统一尺寸、Y 轴向上与地面坐标约定，搭建墙体和地板。\n第 3—5 天：配置透视相机、基础光照和 OrbitControls，处理墙面遮挡。\n第 6—7 天：增加视角重置与窗口自适应，检查不同视角。',
 '交付房间场景原型；旋转、缩放、平移与重置正常，窗口变化后画面无明显拉伸。'),
('家具资源整理与加载', 8,
 '第 1—2 天：选择 5—8 类家具，记录素材来源，统一比例和原点。\n第 3—5 天：编制资源清单，使用 GLTFLoader 加载模型，实现列表添加家具。\n第 6—7 天：增加加载提示与失败处理，检查重复添加和贴图路径。',
 '形成家具资源目录；各类家具可加载，同型号可重复添加且实例编号不同；加载失败有明确提示。'),
('家具选择与界面联动', 8,
 '第 1—2 天：实现鼠标坐标转换与 Raycaster 射线拾取。\n第 3—5 天：由子模型定位整件家具，增加选中框、属性显示与删除操作。\n第 6—7 天：测试空白点击、多家具切换和删除后状态清理。',
 '点击家具能选中整件模型并显示对应属性；点击空白可取消选择，删除后不会继续操作已移除对象。'),
('家具移动旋转与边界', 10,
 '第 1—2 天：接入变换控件和属性输入，限制 XZ 平面移动与 Y 轴旋转。\n第 3—5 天：处理拖动与相机控制冲突，同步数值与布局数据。\n第 6—7 天：更新包围盒，增加越界回退，完成布置流程联调。',
 '能完成添加、选择、移动、旋转与删除；拖动家具时相机不误动；越界时恢复有效位置并提示。'),
('材质纹理与外观面板', 8,
 '第 1—2 天：整理墙面、地板和家具的颜色与纹理预设。\n第 3—5 天：实现材质切换，设置纹理重复比例，处理实例间材质共享。\n第 6—7 天：检查连续切换、模型尺度及缺失纹理的表现。',
 '至少提供两种地板外观及两种指定家具外观；修改某件家具不影响其他独立实例，切换后显示正常。'),
('光照调节与视觉优化', 8,
 '第 1—2 天：实现补光与主光源强度调节，设置合理参数范围。\n第 3—5 天：添加阴影开关，调整阴影质量与渲染像素比。\n第 6—7 天：记录固定场景的初步帧率，检查过亮、过暗和视觉异常。',
 '光照参数变化可实时观察；阴影可按需关闭；形成包含设备、浏览器和场景设置的初步性能记录。'),
('方案保存恢复与校验', 8,
 '第 1—2 天：定义带版本号的 JSON 结构，包含家具、材质与光照参数。\n第 3—5 天：实现 localStorage 保存恢复，模型加载完成后应用布局参数。\n第 6—7 天：校验异常数据与缺失资源，对比恢复结果；有余力时增加文件导入导出。',
 '保存并刷新后能恢复布局；数量、资源编号及变换参数一致，材质和光照正确；异常数据不覆盖有效方案。'),
('整合测试与性能优化', 10,
 '第 1—2 天：测试完整流程、连续操作、窗口变化及资源加载异常。\n第 3—5 天：在两种现代桌面浏览器中验证，控制模型和贴图规模，修复主要问题。\n第 6—7 天：复测问题，记录基础与约 10 件家具场景的性能，冻结功能。',
 '形成测试用例与问题修复记录；核心流程无阻断问题；30 帧/秒作为初步性能目标，报告如实填写实测结果。'),
('整理交付与课堂演示', 6,
 '第 1—2 天：整理源码、素材来源、依赖版本与运行说明，完成静态打包。\n第 3—5 天：制作截图或录屏，整理开发说明和测试记录，完整演练操作过程。\n第 6—7 天：验证打包结果，修复遗漏问题，备份并提交最终版本。',
 '交付程序、源码、素材说明、操作说明和测试记录；按说明可运行，演示覆盖布置、换装、保存与恢复。'),
]

table = doc.add_table(rows=1, cols=4)
table.alignment = WD_TABLE_ALIGNMENT.CENTER
table.autofit = False
widths = [2.25, 8.0, 4.75, 1.5]
for col, width in zip(table.columns, widths):
    col.width = Cm(width)
pr = table._tbl.tblPr
borders = OxmlElement('w:tblBorders')
for edge in ['top', 'left', 'bottom', 'right', 'insideH', 'insideV']:
    e = OxmlElement('w:' + edge)
    for k, v in [('val', 'single'), ('sz', '5'), ('color', 'D9D9D9')]:
        e.set(qn('w:' + k), v)
    borders.append(e)
pr.append(borders)
margin = OxmlElement('w:tblCellMar')
for edge, value in [('top', 105), ('bottom', 105), ('left', 95), ('right', 95)]:
    e = OxmlElement('w:' + edge)
    e.set(qn('w:w'), str(value)); e.set(qn('w:type'), 'dxa'); margin.append(e)
pr.append(margin)

rows = [['周次与阶段', '分段任务安排', '阶段成果与检查标准', '工时']]
for i, (theme, hours, tasks, result) in enumerate(weeks, 1):
    rows.append([f'第 {i} 周\n第 {7*i-6}—{7*i} 天\n{theme}', tasks, result, f'{hours}\n小时'])
for index, values in enumerate(rows):
    row = table.rows[0] if index == 0 else table.add_row()
    row._tr.get_or_add_trPr().append(OxmlElement('w:cantSplit'))
    if index == 0:
        row._tr.get_or_add_trPr().append(OxmlElement('w:tblHeader'))
    for ci, (cell, text, width) in enumerate(zip(row.cells, values, widths)):
        cell.width = Cm(width)
        cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
        shade = OxmlElement('w:shd'); shade.set(qn('w:fill'), 'E9EDF2' if index == 0 else 'FFFFFF')
        cell._tc.get_or_add_tcPr().append(shade)
        p = cell.paragraphs[0]
        p.paragraph_format.first_line_indent = Pt(0)
        p.paragraph_format.space_after = Pt(0)
        p.paragraph_format.line_spacing = 1.15
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER if index == 0 or ci in (0, 3) else WD_ALIGN_PARAGRAPH.LEFT
        r = p.add_run(text); r.font.size = Pt(10); r.bold = index == 0

doc.add_paragraph('3.3 阶段衔接与进度检查', 'Heading 2')
para('第 2 周结束时完成可观察的房间场景，作为家具加载的基础；第 5 周结束时完成家具布置流程，作为材质、光照和方案保存的基础；第 8 周结束时形成可保存恢复的完整版本；第 9 周结束时冻结功能；第 10 周完成材料整理、演示与最终交付。')
para('每周结束时，按表中的成果和检查标准记录已完成内容、遗留问题与实际投入，并保存一个可运行版本。后一阶段开始前，先处理会阻断其开发的前序问题；模型资源整理、操作说明和截图整理可穿插进行。')
para('进度不足时，优先压缩精细模型、复杂阴影、等比例缩放及 JSON 文件导入导出等扩展，保证场景显示、家具添加与选择、移动旋转、材质切换、基础光照及本地保存恢复按顺序完成。第 10 周预留的第 6—7 天仅用于遗漏修复、备份和提交，不再新增大型功能。')

doc.core_properties.title = 'WebGL三维家居软装系统设计思路实现方案与十周详细日程表'
doc.save(target)
check = Document(target)
headings = [p.text for p in check.paragraphs if p.style.name == 'Heading 1']
assert headings == ['1 设计思路', '2 实现方案', '3 实现计划日程表']
assert len(check.tables) == 2 and len(check.tables[-1].rows) == 11
assert sum(item[1] for item in weeks) == 80
all_text = '\n'.join(p.text for p in check.paragraphs) + '\n'.join(c.text for t in check.tables for row in t.rows for c in row.cells)
assert '六周' not in all_text and '60 小时' not in all_text and '十周' in all_text
assert all(f'第 {i} 周' in check.tables[-1].rows[i].cells[0].text for i in range(1, 11))
with ZipFile(target) as z:
    assert z.testzip() is None
print(target)
print('Verified: three main sections, ten weekly rows, 70 calendar days, 80 estimated hours; no stale six-week plan.')
