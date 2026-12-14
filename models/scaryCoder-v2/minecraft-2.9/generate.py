from pathlib import Path
fabric_head="""package app.scarycoder.fabric;
import net.fabricmc.api.ModInitializer;
import net.fabricmc.fabric.api.command.v2.CommandRegistrationCallback;
import net.minecraft.commands.Commands;
import net.minecraft.network.chat.Component;
public final class IdeaMod implements ModInitializer {
@Override public void onInitialize() {
"""
paper_head="""package app.scarycoder.paper;
import org.bukkit.command.*;
import org.bukkit.plugin.java.JavaPlugin;
public final class IdeaPlugin extends JavaPlugin {
"""
mods=[('hello','Hello from Fabric'),('pingmod','pong'),('motd','Welcome to the server'),
      ('rulesinfo','Be kind and respect builds'),('whereami','Command available'),('daytip','Bring a bed'),
      ('modinfo','Idea example mod'),('startguide','Gather wood to start')]
plugins=[('hello','Hello from Paper'),('serverping','pong'),('notice','Welcome to the server'),
         ('rules','Be kind'),('guide','Use /help for commands'),('tip','Sleep before night'),
         ('versionnote','Idea example plugin'),('serverinfo','Paper server online')]
rows=[]
for name,message in mods:
    body=f'''CommandRegistrationCallback.EVENT.register((dispatcher, registryAccess, environment) ->
dispatcher.register(Commands.literal("{name}").executes(ctx -> {{
ctx.getSource().sendSuccess(() -> Component.literal("{message}"), false);
return 1;
}})));
}}
}}'''
    prompt=f'Language: Java. Fabric 1.21.11, Mojang mappings, Fabric API. Package app.scarycoder.fabric; public class IdeaMod. Implement ModInitializer, register server command /{name} responding {message!r}; return complete Java source only.'
    rows.append((fabric_head+body,prompt))
for name,message in plugins:
    body=f'''@Override public void onEnable() {{
PluginCommand command = getCommand("{name}");
if (command != null) command.setExecutor((sender, cmd, label, args) -> {{
sender.sendMessage("{message}");
return true;
}});
}}
}}'''
    prompt=f'Language: Java. Paper 1.21.11 server plugin, package app.scarycoder.paper; public class IdeaPlugin extends JavaPlugin. Register /{name}, send {message!r}. plugin.yml declares the command. Return complete Java source only.'
    rows.append((paper_head+body,prompt))
p=Path('minecraft-skills.tsv')
p.write_text(''.join(code.replace('\n','\\n')+'\t'+prompt+'\n' for code,prompt in rows),encoding='utf-8')
