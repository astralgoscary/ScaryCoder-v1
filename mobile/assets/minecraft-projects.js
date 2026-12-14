(function(root){
 'use strict'
 const targets={
  fabric:{packageName:'app.scarycoder.fabric',className:'IdeaMod',name:'Fabric 1.21.11',system:'Gradle 9.2.1'},
  paper:{packageName:'app.scarycoder.paper',className:'IdeaPlugin',name:'Paper 1.21.11',system:'Maven'}
 }
 function contract(kind){
  if(kind==='fabric')return ' Fabric Minecraft Java 1.21.11, Java 21, official Mojang mappings, Fabric API. Return complete Java source only: package app.scarycoder.fabric; public final class IdeaMod implements ModInitializer. Use net.fabricmc.fabric.api.command.v2.CommandRegistrationCallback with (dispatcher, registryAccess, environment), net.minecraft.commands.Commands, net.minecraft.network.chat.Component. Reply with ctx.getSource().sendSuccess(() -> Component.literal(text), false), return 1. Never reference client types in the common initializer. Do not add Forge/Paper imports.'
  if(kind==='paper')return ' Paper Minecraft Java server 1.21.11, Java 21 and Paper API. Return complete Java source only: package app.scarycoder.paper; public final class IdeaPlugin extends JavaPlugin. Register commands in onEnable with null-safe getCommand. setExecutor takes (sender, command, label, args); sender.sendMessage(text); return true. The workspace will create plugin.yml. Do not add Fabric/Forge imports.'
  return ''
 }
 function matches(kind,code){
  const p=targets[kind];if(!p)return true
  const expected=p.packageName.replace(/\./g,'\\.')
  return new RegExp('\\bpackage\\s+'+expected+'\\s*;').test(code)&&
   new RegExp('\\b(?:public\\s+)?(?:final\\s+)?class\\s+'+p.className+'\\b').test(code)
 }
 const gradle=`plugins { id 'net.fabricmc.fabric-loom-remap' version '1.14.10' }
group = 'app.scarycoder.fabric'
version = '1.0.0'
repositories { mavenCentral() }
dependencies {
   minecraft 'com.mojang:minecraft:1.21.11'
   mappings loom.officialMojangMappings()
   modImplementation 'net.fabricmc:fabric-loader:0.18.6'
   modImplementation 'net.fabricmc.fabric-api:fabric-api:0.141.3+1.21.11'
}
java { toolchain.languageVersion = JavaLanguageVersion.of(21) }
tasks.withType(JavaCompile).configureEach { options.encoding='UTF-8'; options.release=21 }
`
 const settings=`pluginManagement {
   repositories { maven { url = 'https://maven.fabricmc.net/' }; mavenCentral(); gradlePluginPortal() }
}
rootProject.name = 'idea-fabric-mod'
`
 const pom=`<project xmlns="http://maven.apache.org/POM/4.0.0">
  <modelVersion>4.0.0</modelVersion>
  <groupId>app.scarycoder.paper</groupId><artifactId>idea-paper-plugin</artifactId><version>1.0.0</version>
  <properties><maven.compiler.release>21</maven.compiler.release><project.build.sourceEncoding>UTF-8</project.build.sourceEncoding></properties>
  <repositories><repository><id>papermc</id><url>https://repo.papermc.io/repository/maven-public/</url></repository></repositories>
  <dependencies><dependency><groupId>io.papermc.paper</groupId><artifactId>paper-api</artifactId><version>1.21.11-R0.1-SNAPSHOT</version><scope>provided</scope></dependency></dependencies>
  <build><plugins><plugin><groupId>org.apache.maven.plugins</groupId><artifactId>maven-compiler-plugin</artifactId><version>3.14.1</version></plugin></plugins></build>
</project>
`
 function files(kind,code){
  const p=targets[kind];if(!p)return []
  const out=[{path:'src/main/java/'+p.packageName.replaceAll('.','/')+'/'+p.className+'.java',content:code}]
  if(kind==='fabric'){
   const meta={schemaVersion:1,id:'scarycoder_idea',version:'1.0.0',name:'ScaryCoder Idea',environment:'*',entrypoints:{main:['app.scarycoder.fabric.IdeaMod']},depends:{minecraft:'1.21.11',java:'>=21',fabricloader:'>=0.18.6','fabric-api':'0.141.3+1.21.11'}}
   out.push({path:'build.gradle',content:gradle},{path:'settings.gradle',content:settings},
    {path:'src/main/resources/fabric.mod.json',content:JSON.stringify(meta,null,2)+'\n'},
    {path:'README.txt',content:'Fabric 1.21.11. На ПК: Java 21, Gradle 9.2.1, gradle build. Перенесите remapped JAR из build/libs в mods вместе с Fabric API. Не устанавливайте на Paper. Проверьте пользовательский код перед запуском.\n'})
  }else{
   const cmds=[...new Set([...code.matchAll(/getCommand\s*\(\s*"([a-z][a-z0-9_]{0,31})"/g)].map(m=>m[1]))].slice(0,12)
   const plugin="name: ScaryCoderIdea\nversion: '1.0.0'\nmain: app.scarycoder.paper.IdeaPlugin\napi-version: '1.21.11'\n"+
     (cmds.length?'commands:\n'+cmds.map(n=>'  '+n+':\n    usage: /'+n+'\n').join(''):'')
   out.push({path:'pom.xml',content:pom},{path:'src/main/resources/plugin.yml',content:plugin},
    {path:'README.txt',content:'Paper 1.21.11. На ПК: Java 21, Maven 3.9+, mvn package. Перенесите JAR из target в plugins. Это не мод Fabric. Для динамических команд дополните plugin.yml вручную. Проверьте пользовательский код перед запуском.\n'})
  }
  return out
 }
 function commandQuery(text){
  const m=String(text).trim().match(/^(?:(?:сделай|создай|добавь)\s+)?команд[ау]?\s+\/([a-z][a-z0-9_]{0,31})\s*(?:→|->|:|отвечает)\s*(?:«([^»\r\n]{1,200})»|"([^"\r\n]{1,200})")$/iu)
  return m?{name:m[1].toLowerCase(),text:m[2]||m[3]}:null
 }
 function starter(kind,name='idea',reply='ScaryCoder Idea'){
  if(!/^[a-z][a-z0-9_]{0,31}$/.test(name)||new Set(['stop','restart','op','deop','ban','ban-ip','unban','pardon','kick','whitelist','kill','gamemode','tp','teleport','give','reload','seed','execute']).has(name))return ''
  const literal=JSON.stringify(String(reply).slice(0,200).replace(/[\u0000-\u001f\u007f\u2028\u2029]/g,' '))
  const command=JSON.stringify(name)
  if(kind==='fabric')return [
   'package app.scarycoder.fabric;',
   'import net.fabricmc.api.ModInitializer;',
   'import net.fabricmc.fabric.api.command.v2.CommandRegistrationCallback;',
   'import net.minecraft.commands.Commands;',
   'import net.minecraft.network.chat.Component;',
   'public final class IdeaMod implements ModInitializer {',
   '  @Override public void onInitialize() {',
   '    CommandRegistrationCallback.EVENT.register((dispatcher, registryAccess, environment) ->',
   '      dispatcher.register(Commands.literal('+command+').executes(ctx -> {',
   '        ctx.getSource().sendSuccess(() -> Component.literal('+literal+'), false);',
   '        return 1;',
   '      })));',
   '  }',
   '}',
  ].join('\n')+'\n'
  if(kind==='paper')return [
   'package app.scarycoder.paper;',
   'import org.bukkit.command.PluginCommand;',
   'import org.bukkit.plugin.java.JavaPlugin;',
   'public final class IdeaPlugin extends JavaPlugin {',
   '  @Override public void onEnable() {',
   '    PluginCommand configured = getCommand('+command+');',
   '    if (configured != null) configured.setExecutor((sender, command, label, args) -> {',
   '      sender.sendMessage('+literal+');',
   '      return true;',
   '    });',
   '  }',
   '}',
  ].join('\n')+'\n'
  return ''
 }
 function joinStarter(kind,message){
  const literal=JSON.stringify(String(message).slice(0,200).replace(/[\u0000-\u001f\u007f\u2028\u2029]/g,' '))
  if(kind==='fabric')return [
   'package app.scarycoder.fabric;',
   'import net.fabricmc.api.ModInitializer;',
   'import net.fabricmc.fabric.api.networking.v1.ServerPlayConnectionEvents;',
   'import net.minecraft.network.chat.Component;',
   'public final class IdeaMod implements ModInitializer {',
   '  @Override public void onInitialize() {',
   '    ServerPlayConnectionEvents.JOIN.register((handler, sender, server) ->',
   '      handler.getPlayer().sendSystemMessage(Component.literal('+literal+')));',
   '  }',
   '}',
  ].join('\n')+'\n'
  if(kind==='paper')return [
   'package app.scarycoder.paper;',
   'import org.bukkit.event.EventHandler;',
   'import org.bukkit.event.Listener;',
   'import org.bukkit.event.player.PlayerJoinEvent;',
   'import org.bukkit.plugin.java.JavaPlugin;',
   'public final class IdeaPlugin extends JavaPlugin implements Listener {',
   '  @Override public void onEnable() {',
   '    getServer().getPluginManager().registerEvents(this, this);',
   '  }',
   '  @EventHandler public void onJoin(PlayerJoinEvent event) {',
   '    event.getPlayer().sendMessage('+literal+');',
   '  }',
   '}',
  ].join('\n')+'\n'
  return ''
 }
 const api={contract,files,matches,targets,starter,joinStarter,commandQuery}
 if(typeof module==='object'&&module.exports)module.exports=api;else root.ScaryMinecraft=api
})(globalThis)
