import { NtExecutable, NtExecutableResource, Resource, Data } from 'resedit'
import fs from 'node:fs'
const exe = NtExecutable.from(fs.readFileSync(process.argv[2]), {
  ignoreCert: true,
})
const resources = NtExecutableResource.from(exe)
const icon = Data.IconFile.from(
  fs.readFileSync(new URL('./native/App.ico', import.meta.url)),
)
for (const group of Resource.IconGroupEntry.fromEntries(resources.entries)) {
  Resource.IconGroupEntry.replaceIconsForResource(
    resources.entries,
    group.id,
    group.lang,
    icon.icons.map((i) => i.data),
  )
}
for (const info of Resource.VersionInfo.fromEntries(resources.entries)) {
  for (const lang of info.getAllLanguagesForStringValues())
    info.setStringValues(lang, {
      ProductName: '知页',
      FileDescription: '知页',
      CompanyName: '知页',
      OriginalFilename: 'ZhiYe.exe',
      InternalName: 'ZhiYe',
    })
  info.setFileVersion(1, 0, 0, 0)
  info.setProductVersion(1, 0, 0, 0)
  info.outputToResourceEntries(resources.entries)
}
resources.outputResource(exe)
fs.writeFileSync(process.argv[3], Buffer.from(exe.generate()))
