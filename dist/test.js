function test() {
   const files = getAllFilesWithLiquidFromFolder(["1Ph2RDKN09zbTYMpbePB_7-1Zu19c69lO"])
   files.forEach( file => {
    console.log(file.name, file.mimeType)
   })
}
