"""Build in a private staging directory. Python 3.10+ and Node 22+."""
from pathlib import Path
import plistlib, shutil, subprocess, sys, os, hashlib, urllib.request, zipfile
root=Path(__file__).resolve().parent
stage=Path(os.getenv('ZY_BUILD',root/'build')).resolve()
stage.mkdir(parents=True,exist_ok=True)
run=lambda *args:subprocess.run(list(map(str,args)),check=True)
def bundle(target):
    mac=target=='darwin-arm64'
    filename=f'electron-v45.8.2-{target}.zip'
    archive=stage/filename
    if not archive.exists():
        urllib.request.urlretrieve('https://github.com/electron/electron/releases/download/v45.8.2/'+filename,archive)
    digest=hashlib.sha256(archive.read_bytes()).hexdigest()
    if digest+' *'+filename not in (root/'runtime.sha256').read_text():raise ValueError('Runtime checksum mismatch')
    folder=stage/('mac' if mac else 'win')
    if not folder.exists():
        if mac:run('ditto','-xk',archive,folder)
        else:
            with zipfile.ZipFile(archive) as z:z.extractall(folder)
    if mac:
        app=folder/'知页.app'
        if not app.exists():(folder/'Electron.app').rename(app)
        content=app/'Contents'
        resources=content/'Resources'
        for license in ['LICENSE','LICENSES.chromium.html']:shutil.copy(folder/license,resources)
        info=content/'Info.plist'
        props=plistlib.loads(info.read_bytes())
        props.update(CFBundleDisplayName='知页',CFBundleName='知页',CFBundleIdentifier='cn.zhiye.study',CFBundleVersion='2',CFBundleShortVersionString='1.1.0',CFBundleDevelopmentRegion='zh_CN',LSMinimumSystemVersion='14.0',LSApplicationCategoryType='public.app-category.productivity')
        for k in list(props):
            if k.endswith('UsageDescription') or k in ['ElectronAsarIntegrity','NSAppTransportSecurity']:del props[k]
        info.write_bytes(plistlib.dumps(props))
        shutil.copy(root/'native/App.icns',resources/'electron.icns')
    else:
        resources=folder/'resources'
        if (folder/'electron.exe').exists():
            run('node',root/'brand.mjs',folder/'electron.exe',folder/'ZhiYe.exe')
            (folder/'electron.exe').rename(stage/'electron-original.exe')
    (resources/'default_app.asar').unlink(missing_ok=True)
    shutil.copytree(root/'app',resources/'app',dirs_exist_ok=True)
    if mac:
        run('codesign','--force','--deep','--sign','-',app)
        run('codesign','--verify','--deep','--strict',app)
        if '--zip' in sys.argv:run('ditto','-c','-k','--norsrc','--keepParent',app,stage/'ZhiYe-macOS-arm64.zip')
    elif '--zip' in sys.argv:
        shutil.make_archive(str(stage/'ZhiYe-Windows-x64'),'zip',stage,'win')
    print('Built',target,folder)
if 'mac' in sys.argv:bundle('darwin-arm64')
if 'win' in sys.argv:bundle('win32-x64')
