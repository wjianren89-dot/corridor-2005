# Git版本管理说明

## 打开仓库并查看Git树

在本项目根目录打开终端，运行：

```powershell
git status
git log --all --graph --decorate --oneline
```

Git树显示真实创建的提交，但2026年11月12日以前的阶段是留存文件回溯导入，不是当日提交。
archive/开头的标签标记资料阶段；main是继续开发的分支。不要通过修改系统时间来制造历史。

## 后续每次完成一项修改

```powershell
git status
git diff
git add 02-source 03-tests 04-docs
git commit -m "fix: 说明这次实际修复的问题"
```

按实际改动选择需要添加的目录；生成网页有改动时再添加05-delivery。提交前检查暂存差异。
当前仓库本地身份为中性导入身份。后续如需个人署名，请用自己的真实信息设置本仓库git config user.name和user.email。

## 查看历史快照

```powershell
git tag --list
git show archive/initial-v1.0.0:02-source/package.json
git diff archive/layouts-v1.2.0 archive/lighting-v1.3.0 -- 02-source/app.js
```

先查看状态、保存现有改动，再考虑切换旧版本。无需切换也可以用git show和git diff查看历史。
家具风格阶段的独立页面位于07-retrospective/history-evidence/styles-2026-10-20/index-before-layouts.html。

## 备份与截图

完整.bundle备份包含提交、标签和main分支，可用git clone 备份文件.bundle 新目录恢复。
生成的Git历史查看页读取实际git log数据，截图展示的是该查看页，不冒充IDE或开发当日截图。
课程提交可注明：历史归档补建于2026年11月12日，原阶段日期以资料记录为依据。
