from pathlib import Path
import json
import re
import hashlib
from docx import Document
from docx.shared import Inches, Pt, RGBColor
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.enum.text import WD_ALIGN_PARAGRAPH

ROOT = Path(r'C:\Users\42629\Documents\Codex\2026-10-19\wo-s')
WORK = ROOT / 'work' / 'project004-三维家居软装交互展示'
OUT = ROOT / 'outputs' / 'project004-三维家居软装交互展示'
TITLE = '三维家居软装交互展示系统计算机图形学知识应用分析'
FILENAME = '三维家居软装交互展示系统_计算机图形学知识应用分析.docx'

sections = [
('一 项目概况与知识应用思路', [
'基于 WebGL 的三维家居软装交互展示系统，是将计算机图形学知识应用于室内空间展示与家具布置的课程项目。用户能够在浏览器中观察房屋，切换户型与楼层，添加家具，调整家具的位置和朝向，并体验不同材质、时间、天气及灯光组合。本文结合项目中的实际代码，说明相关知识点的基本原理、具体应用位置及实现程度，为计算机图形学课程报告与项目答辩提供依据。',
'项目使用 Three.js 组织三维场景，并通过 WebGLRenderer 调用浏览器的图形渲染能力。家具、墙体和灯具首先被表示为几何模型，再经过坐标变换、相机投影、材质与光照计算，形成屏幕上的图像；鼠标操作则通过射线拾取与几何求交转换成三维编辑行为。底层光栅化和着色工作主要由图形库及 GPU 完成，项目代码负责场景数据、模型组合、参数控制和交互逻辑。因此，本项目体现的是图形学原理在完整应用中的组织与运用，并未自行编写一套底层渲染引擎。'
]),
('二 几何建模与层次化场景组织', [
'几何建模解决的是物体如何在计算机中表示的问题。系统主要采用程序化建模方式，通过立方体、圆角盒体、圆柱体和球体等基本几何体组合出家具。以沙发为例，坐垫、靠背、扶手和支撑脚分别由适合的几何体构成，再按相对位置组合成整体。墙体、楼板、楼梯踏步和柜体也采用类似方法。这些形体最终由顶点和三角形网格描述，便于 GPU 进行绘制。相关实现主要位于 app.js 的 makeFurniture() 以及 floorplans.js 的 buildHouse() 中。',
'对于弯曲支架、花瓶及灯罩，系统还应用了曲线与曲面建模知识。style-furniture.js 中的 tube() 利用 TubeGeometry 沿路径生成管状结构，路径可以由线段组合，也可以采用 CatmullRomCurve3 曲线；jar() 使用 LatheGeometry，将二维轮廓绕轴旋转形成花瓶表面。圆环几何体则用于环形装饰。这些方法使家具不局限于方盒组合，也体现了截面、路径、旋转曲面和离散采样之间的关系。具体几何生成算法由 Three.js 提供，项目通过配置控制点、半径和分段数进行应用。',
'系统通过 Group 将家具零件组成层次结构。例如移动一把椅子时，只需要修改椅子整体节点的位置，椅背、椅面和椅腿就会共同移动。房屋模型也按楼层组织节点，以支持单层查看和整体展示。这属于场景图与父子坐标系的应用：子物体保留局部位置，最终显示位置由父节点和自身的变换共同决定。'
]),
('三 坐标变换与相机投影', [
'三维坐标系是家具摆放和空间展示的基础。项目使用 XZ 平面表示地面，以 Y 轴表示高度；家具移动通常改变 X、Z 坐标，旋转主要绕 Y 轴进行，Loft 的楼层则通过不同的 Y 坐标区分。模型内部还使用缩放调整零件比例。平移、旋转和缩放可以由矩阵统一表达，父子节点的变换通过矩阵组合传递，使模型从局部坐标转换到场景中的世界坐标。系统中的家具旋转、楼层转移以及低墙展示都依赖这些变换。',
'相机决定用户从什么位置、朝哪个方向观察场景。项目主视图使用 PerspectiveCamera，利用透视投影产生近大远小的视觉效果；OrbitControls 则允许用户围绕目标旋转、缩放和移动视角。切换全屋视角时，setView() 根据户型范围与相机视场角计算观察距离，使不同面积的房屋尽可能完整地出现在画面中。窗口尺寸变化后，程序更新相机宽高比与投影矩阵，避免模型显示被不正确地拉伸。',
'从数学关系看，顶点依次经过模型变换、观察变换和投影变换，再经过透视除法与视口映射，最终对应屏幕位置。项目中的“俯视”是将同一台透视相机移动到房屋上方，并没有改用正交相机。因此，它适合观察布置关系，但不能直接等同于具有严格比例的工程平面图。该区别也说明，相机位置与投影方式是两个不同的图形学概念。'
]),
('四 纹理映射与材质表现', [
'仅有几何外形还不能充分区分木材、金属和布艺，系统因此使用纹理映射和材质参数丰富物体表面。app.js 中的 texture() 与 style-furniture.js 中的 surface() 利用二维 Canvas 绘制木纹、地毯、石材、藤编和纸质等图案，再生成 CanvasTexture 应用到模型上。纹理坐标通常由基本几何体自动提供；设置重复方式和重复次数，可以控制图案在表面铺贴的密度。这里应用的是二维图像到三维表面的映射，并未进行复杂模型的手工 UV 展开。',
'材质方面，项目采用 MeshStandardMaterial，通过颜色、粗糙度、金属度、透明度和自发光等参数表现表面性质。较高粗糙度可用于表现布料和哑光木材，较低粗糙度配合金属度可表现灯架和金属家具。透明材质用于玻璃，自发光参数用于增强灯罩的发亮外观。需要区分的是，自发光材质主要改变模型自身的显示效果，实际照亮周围家具仍需要场景中的光源。项目使用了基于物理渲染的材质模型，但未完成真实材料测量、玻璃折射和复杂反射等完整物理模拟。'
]),
('五 光照模型与阴影生成', [
'光照计算用于描述表面在光源作用下的明暗与色彩。表面法线决定了表面的朝向，是判断光线如何作用于物体的重要信息。项目通过太阳方向光、半球光和辅助方向光构建室内环境：DirectionalLight 表现太阳的统一照射方向，HemisphereLight 以天空与地面两种颜色近似环境照明，辅助光则改善局部过暗的视觉效果。TIME_PRESETS 与 applyTimeLighting() 会调整太阳位置、颜色、强度和曝光参数，从而区分清晨、正午、黄昏及夜晚。',
'人工照明采用点光源和聚光灯。点光源适合表现台灯、落地灯等附近的局部照明，光照效果受强度、距离和衰减参数影响；聚光灯具有明确的照射方向和锥形范围，可用于突出局部家具或区域。attachFixtureLight() 将光源绑定到灯具节点，applyArtificialLighting() 调整灯具颜色与亮度。系统由此能够表现暖光、冷光及混合光氛围。不过，当前参数主要用于视觉展示，没有经过照度计标定，也没有依据地理位置和真实日期计算太阳轨迹，因此不能作为建筑采光或照明达标的测量结果。',
'阴影进一步表现物体之间的遮挡关系。项目启用了阴影贴图，并使用 PCFSoftShadowMap 改善阴影边缘；太阳方向光从自身视角生成深度信息，渲染场景时据此判断某个表面是否被其他物体遮住。家具和墙体设置了投射、接收阴影的属性，因此太阳角度变化可以改变阴影的位置与形态。阴影贴图分辨率和偏移参数会影响边缘质量及表面伪影。当前主要由太阳光投射阴影，灯具光源没有普遍开启阴影，聚光灯也明确关闭了投影。因此，现有版本不能描述为“每盏灯都会产生完整的真实阴影”，更没有实现光线追踪或全局光照。'
]),
('六 渲染流程与可见性处理', [
'场景完成建模与灯光配置后，需要通过渲染流程生成图像。系统在 requestAnimationFrame 驱动的循环中更新相机控制和天气状态，再调用 renderer.render(scene, camera)。底层渲染过程包括顶点变换、图元处理、光栅化以及片元着色等环节，其中光栅化把三角形覆盖范围转换为屏幕上的片元，着色计算决定其颜色。应用代码没有单独编写 GLSL 着色器，而是使用 Three.js 提供的材质和渲染管线。',
'深度测试用于比较片元距离相机的远近，使前方家具遮住后方家具，避免画面仅由添加物体的先后顺序决定。系统的选中包围框是一个有意的例外：它关闭深度测试并提高绘制顺序，使编辑提示更容易看见。渲染器还开启抗锯齿以改善模型边缘，配置 sRGB 输出和 ACES 色调映射以处理颜色显示及亮度范围。深度测试、阴影贴图与色调映射各自解决不同问题，共同影响最终画面的可读性和空间感。'
]),
('七 射线拾取与家具交互约束', [
'鼠标点击发生在二维屏幕上，而家具位于三维空间，因此需要建立两者之间的对应关系。pick() 首先把鼠标相对画布的位置转换为范围约为负一到一的标准化设备坐标，再通过 Raycaster 从相机生成指向场景的射线，检测射线与家具网格的交点。程序取得优先命中的可见家具，并从零件节点向上查找所属的家具整体，完成选中操作。这里的射线检测用于交互拾取，与通过大量光线计算画面的光线追踪渲染不是同一项功能。',
'拖拽家具时，系统进一步计算鼠标射线与当前楼层水平面的交点。用户按下沙发时，程序记录交点与沙发原点之间的偏移；鼠标移动后，根据新的交点加上原偏移更新家具位置，并固定其 Y 坐标，避免家具悬浮。拖拽期间会暂时关闭相机控制，防止移动家具时视角同时旋转。该过程综合应用了射线与平面求交、向量运算、坐标变换以及交互状态管理。',
'为限制家具移出房间，constrain() 使用 Box3 获取家具在世界坐标中的轴对齐包围盒，并将其与房间边界比较。家具接近墙边时，程序修正位置；旋转后如果无法容纳，也会限制不合适的操作。这种 AABB 约束计算简单，适合课程项目的基础布置功能，但旋转家具的包围盒可能比实际外形更宽。当前实现主要检查家具与房间范围的关系，尚未形成家具之间、门洞、楼梯及全部固定设施之间的完整碰撞检测，也不能自动保证通行宽度。'
]),
('八 户型平面映射与多楼层展示', [
'户型功能体现了二维图形、空间数据与三维建模的关联。floorplans.js 使用房间位置、宽度、进深和楼层等数据描述空间；planSVG() 根据这些数据生成二维房间轮廓、门窗示意和文字，buildHouse() 则生成对应的地板、墙体与开口。把房间原始坐标平移到房屋中心附近，可以得到适合三维场景使用的坐标。因而，同一套数据能够驱动平面展示与立体展示，降低分别维护两套户型时发生不一致的风险。',
'Loft 展示通过楼层高度、楼梯结构及楼层节点的可见性控制表现上下空间关系。低墙展示通过调整墙体高度或隐藏部分构件，减少外墙对室内家具的遮挡，方便编辑与观察。当前方式不属于任意截面的实时几何切割，也不是对房地产户型图片进行自动识别后生成模型。户型图及三维场景服务于课程展示，不能替代建筑测绘和施工设计成果。'
]),
('九 天气粒子动画与实时运行优化', [
'天气效果将粒子系统、动画和大气表现应用到家居展示中。系统以 BufferGeometry 保存大量位置数据，用 LineSegments 表现雨丝，用 Points 表现雪等粒子，并在每一帧更新位置，使其向下运动或轻微摆动。粒子离开设定范围后重新回到上方，形成连续降水的视觉效果。Fog 通过随距离变化的混合效果降低远处物体的对比度，结合背景色营造薄雾、阴雨和沙尘等氛围；雷雨效果还会短暂提高光源强度，近似闪电照亮场景的感觉。',
'以“雨天室内暖光”为例，蓝灰色背景与雾效首先建立室外冷色氛围，持续运动的雨线表现降雨，再由暖色灯具照亮附近家具，形成冷暖对比。这个效果由粒子运动、材质反应、光源叠加和曝光设置共同完成。现有雨雪属于视觉粒子模拟，尚未处理完整的屋顶遮挡、雨滴碰撞、积水反射和流体运动；粒子位移主要按帧更新，尚未统一按帧间时间计算，因此不同帧率下的动画速度可能存在差异。',
'实时图形还需要平衡画面质量与运行成本。项目限制渲染像素比，复用部分纹理，并在切换资源时释放不再使用的几何体、材质及纹理，以减少显存占用。帧率显示可用于观察运行状态，但不能替代在不同设备上的正式性能测试。后续可根据测量结果调整粒子数量、阴影分辨率和灯光数量，并采用基于时间的动画更新方式提高表现的一致性。'
]),
('十 综合认识与课程学习总结', [
'本项目的图形学知识可以沿着“建立物体、组织空间、生成画面、实现操作”这一过程理解。几何建模确定家具和房屋的形状，层次结构与空间变换确定它们的位置关系，相机投影把三维场景转换成可观察的画面，材质、纹理、光照和阴影决定外观，射线拾取与包围盒约束则使用户能够直接操作三维对象。户型映射、多楼层展示与天气动画是在这些基础能力上的综合扩展。',
'对于虚拟现实技术专业的学习，本项目能够帮助理解图形学公式与实际界面功能之间的联系。例如，“拖动沙发”背后包含坐标转换与求交，“切换黄昏”背后包含光源参数与曝光调整，“查看 Loft 上层”背后包含层次建模和可见性控制。项目已经具备可用于教学说明的知识应用链条，但真实照明分析、复杂碰撞、物理天气和工程级户型准确性仍属于后续改进方向。报告与答辩应以现有实现为依据，准确说明 Three.js 提供的底层能力和项目自行组织的应用逻辑。'
]),
('实现依据', [
'本报告依据项目 02-source 目录中的实际代码整理。app.js 主要对应家具创建、相机控制、材质光照、拾取拖拽、边界约束与天气渲染；floorplans.js 主要对应户型数据、二维平面绘制、墙体构建和楼层展示；style-furniture.js 主要对应家具样式、曲线曲面建模和表面纹理。文中功能说明以源码核对为依据，不将预期扩展或未验证效果列为已完成成果。'
])]

doc = Document()
sec = doc.sections[0]
sec.page_width, sec.page_height = Inches(8.5), Inches(11)
sec.top_margin, sec.bottom_margin = Inches(.76), Inches(.76)
sec.left_margin, sec.right_margin = Inches(.83), Inches(.83)
sec.header_distance, sec.footer_distance = Inches(.3), Inches(.32)

def style_font(style, east, size, bold=False):
    style.font.name = 'Times New Roman'
    style.font.size = Pt(size)
    style.font.bold = bold
    style.font.italic = False
    style.font.color.rgb = RGBColor(0,0,0)
    rf = style.element.get_or_add_rPr().get_or_add_rFonts()
    for attr in ['asciiTheme','eastAsiaTheme','hAnsiTheme','cstheme']:
        rf.attrib.pop(qn('w:'+attr),None)
    rf.set(qn('w:eastAsia'),east)
    rf.set(qn('w:ascii'),'Times New Roman')
    rf.set(qn('w:hAnsi'),'Times New Roman')
    rf.set(qn('w:hint'),'default')
    pp=style.element.get_or_add_pPr()
    for tag in ['pBdr','numPr']:
        for node in list(pp.findall(qn('w:'+tag))):
            pp.remove(node)

normal=doc.styles['Normal']
style_font(normal,'宋体',12)
normal.paragraph_format.line_spacing = 1.3
normal.paragraph_format.space_after = Pt(4)
normal.paragraph_format.first_line_indent = Pt(24)
normal.paragraph_format.widow_control = True
style_font(doc.styles['Title'],'黑体',20,True)
doc.styles['Title'].paragraph_format.space_after = Pt(10)
doc.styles['Title'].paragraph_format.first_line_indent = Pt(0)
doc.styles['Title'].paragraph_format.keep_with_next = True
doc.styles['Title'].paragraph_format.line_spacing=1.2
style_font(doc.styles['Heading 1'],'黑体',14,True)
hp=doc.styles['Heading 1'].paragraph_format
hp.space_before, hp.space_after = Pt(12), Pt(6)
hp.first_line_indent = Pt(0)
hp.keep_with_next = True
hp.keep_together = True
style_font(doc.styles['Subtitle'],'宋体',10.5)
sp=doc.styles['Subtitle'].paragraph_format
sp.space_after=Pt(10)
sp.first_line_indent=Pt(0)
sp.keep_with_next=True

p=doc.add_paragraph('三维家居软装交互展示系统\n计算机图形学知识应用分析','Title')
p.alignment=WD_ALIGN_PARAGRAPH.CENTER
p=doc.add_paragraph('计算机图形学课程项目说明', 'Subtitle')
p.alignment=WD_ALIGN_PARAGRAPH.CENTER
for heading, paras in sections:
    doc.add_heading(heading,level=1)
    for text in paras:
        doc.add_paragraph(text)

footer=sec.footer.paragraphs[0]
footer.alignment=WD_ALIGN_PARAGRAPH.CENTER
footer.paragraph_format.first_line_indent=Pt(0)
footer.paragraph_format.space_after=Pt(0)
run=footer.add_run()
run.font.name='Times New Roman'
run.font.size=Pt(9)
field=OxmlElement('w:fldSimple')
field.set(qn('w:instr'),'PAGE')
run._r.addnext(field)

doc.core_properties.title=TITLE
doc.core_properties.subject='计算机图形学课程项目知识点与实际应用分析'
doc.core_properties.author=''
doc.core_properties.keywords='WebGL Three.js 三维家居 计算机图形学 课程报告'
OUT.mkdir(parents=True,exist_ok=True)
(WORK/'04-docs').mkdir(parents=True,exist_ok=True)
output=OUT/FILENAME
doc.save(output)
doc.save(WORK/'04-docs'/FILENAME)

md='# '+TITLE+'\n\n'
for h, ps in sections:
    md+='## '+h+'\n\n'+'\n\n'.join(ps)+'\n\n'
(WORK/'04-docs'/'计算机图形学知识应用分析.md').write_text(md,encoding='utf-8')

saved=Document(output)
actual='\n'.join(p.text for p in saved.paragraphs)
body='\n'.join(p for h,ps in sections[:-1] for p in ps)
han=len(re.findall(r'[\u4e00-\u9fff]',body))
nonspace=len(re.sub(r'\s','',body))
assert han>=1000
assert all(p in actual for _,ps in sections for p in ps)
assert len([p for p in saved.paragraphs if p.style.name=='Heading 1'])==len(sections)
assert not any(s in actual for s in ['TODO','待补充','XXX'])
verification={
 'output':str(output),'body_chinese_characters':han,
 'body_nonwhitespace_characters':nonspace,'paragraphs':len(saved.paragraphs),
 'heading_count':len(sections),'file_bytes':output.stat().st_size,
 'content_readback':'passed','count_excludes':'title headings subtitle implementation appendix',
 'sources':{f:hashlib.sha256((WORK/'02-source'/f).read_bytes()).hexdigest()
            for f in ['app.js','floorplans.js','style-furniture.js']}
}
(WORK/'06-temp'/'graphics-report-validation.json').write_text(json.dumps(verification,ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps(verification,ensure_ascii=False,indent=2))
