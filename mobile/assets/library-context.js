(function (root) {
  'use strict';

  const PY = 'https://docs.python.org/3/library/';
  const CPP = 'https://eel.is/c++draft/';
  const JAVA = 'https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/';
  const F = 'https://docs.fabricmc.net/develop/';
  const P = 'https://docs.papermc.io/paper/dev/';
  const T = 'https://core.telegram.org/bots/api#';
  const data = [
    ['python','stdlib','pathlib',['pathlib','pathlib.Path','Path.read_text','Path.write_text','Path.mkdir'], 'Path.read_text() и write_text() работают с текстом; указывайте encoding="utf-8". mkdir(parents=True, exist_ok=True) создаёт недостающих родителей.',PY+'pathlib.html'],
    ['python','stdlib','json',['json','json.loads','json.dumps','json.load','json.dump','JSONDecodeError'], 'loads/dumps работают со строкой, load/dump — с файловым объектом. Некорректный JSON вызывает JSONDecodeError.',PY+'json.html'],
    ['python','stdlib','sqlite3',['sqlite3','sqlite3.connect','executemany','sqlite3.Row'], 'Значения передавайте через параметры SQL (например, ?), не f-строкой. with connection управляет транзакцией, но не закрывает соединение.',PY+'sqlite3.html'],
    ['python','stdlib','asyncio',['asyncio','asyncio.run','asyncio.gather','create_task','asyncio.to_thread','TaskGroup'], 'asyncio.run() запускает верхнеуровневую корутину, но не вызывается внутри уже работающего цикла в том же потоке. Блокирующий ввод-вывод можно вынести в to_thread().',PY+'asyncio.html'],
    ['python','stdlib','unittest',['unittest','unittest.TestCase','assertRaises','unittest.mock','unittest discovery'], 'Сценарии наследуют unittest.TestCase; имена тестовых методов начинаются с test_. Для исключений используйте with self.assertRaises(...).',PY+'unittest.html'],
    ['python','stdlib','argparse',['argparse','ArgumentParser','add_argument','parse_args'], 'Описывайте позиционные аргументы и флаги через add_argument(), затем вызывайте parse_args(). Для переключателя подходит action="store_true".',PY+'argparse.html'],
    ['python','stdlib','collections.Counter',['collections.Counter','Counter','most_common'], 'Counter считает хешируемые элементы, для отсутствующего ключа возвращает 0. most_common(n) даёт список пар элемент–частота.',PY+'collections.html#collections.Counter'],
    ['python','stdlib','collections.deque',['collections.deque','deque','appendleft','popleft'], 'deque поддерживает эффективное добавление и удаление с обоих концов. Для очереди используйте append() и popleft().',PY+'collections.html#collections.deque'],
    ['python','stdlib','dataclasses',['dataclasses','@dataclass','dataclass','default_factory','dataclasses.field'], 'Для изменяемых значений по умолчанию используйте field(default_factory=list), чтобы экземпляры не делили один список.',PY+'dataclasses.html'],
    ['python','stdlib','datetime / zoneinfo',['datetime','zoneinfo','ZoneInfo','datetime.now','timezone.utc'], 'Для однозначного момента используйте timezone-aware datetime. ZoneInfo принимает имя IANA, если соответствующая база часовых поясов доступна.',PY+'zoneinfo.html'],
    ['python','stdlib','csv',['csv.reader','csv.writer','csv.DictReader','csv.DictWriter','csv'], 'Открывайте CSV-файл для csv.reader/writer с newline="" и нужной кодировкой; настройте delimiter для формата источника.',PY+'csv.html'],
    ['python','stdlib','re',['re.compile','re.fullmatch','re.search','re.findall','re.sub','регулярные выражения python'], 'search() ищет совпадение внутри строки, fullmatch() требует совпадения со всей строкой. Для шаблонов обычно удобны raw-строки r"...".',PY+'re.html'],
    ['python','stdlib','heapq',['heapq','heappush','heappop','heapify','heapq.nsmallest'], 'Обычный heapq — min-heap: heappop извлекает наименьшее, heapify меняет список на месте.',PY+'heapq.html'],
    ['python','stdlib','itertools',['itertools','itertools.chain','itertools.product','itertools.groupby','itertools.islice'], 'itertools возвращает итераторы. groupby группирует соседние элементы с одинаковым ключом, не все совпадения по всему входу.',PY+'itertools.html'],
    ['python','stdlib','logging',['logging','logging.getLogger','logging.basicConfig','logging.Logger','python logging'], 'В библиотечном модуле используйте getLogger(__name__); обработчики и уровень настраивает приложение. Не записывайте секреты в логи.',PY+'logging.html'],

    ['cpp','stdlib','std::vector',['std::vector','std::vector::reserve','std::vector::resize','vector::reserve','vector::resize','<vector>','vector'], 'reserve() увеличивает ёмкость, но не размер. При перераспределении памяти ссылки, указатели и итераторы на элементы становятся недействительными.',CPP+'vector.capacity'],
    ['cpp','stdlib','std::sort / std::stable_sort',['std::sort','std::stable_sort','<algorithm>','strict weak ordering'], 'std::sort сортирует диапазон итераторов с random access; компаратор задаёт строгое слабое упорядочение. Для сохранения порядка равных элементов нужен stable_sort.',CPP+'alg.sort'],
    ['cpp','stdlib','std::ranges::sort',['std::ranges::sort','ranges::sort','std::ranges','ranges::','<ranges>'], 'std::ranges::sort доступна с C++20, объявлена в <algorithm>; принимает диапазон либо пару итератор/сентинел и поддерживает проекцию.',CPP+'alg.sort'],
    ['cpp','stdlib','std::string_view',['std::string_view','string_view','<string_view>'], 'C++17. Представление не владеет символами: источник должен жить дольше view. data() не обещает нулевого окончания за пределами view.',CPP+'string.view'],
    ['cpp','stdlib','std::span',['std::span','<span>','span::subspan'], 'C++20. span — невладеющее представление непрерывных элементов. Не храните span после уничтожения или перемещения его хранилища.',CPP+'views.span'],
    ['cpp','stdlib','std::optional',['std::optional','<optional>','optional::value','std::nullopt','optional::value_or'], 'C++17. Перед разыменованием проверьте наличие значения. value() у пустого optional выбрасывает bad_optional_access, value_or() даёт запасное значение.',CPP+'optional'],
    ['cpp','stdlib','std::unique_ptr / std::make_unique',['std::unique_ptr','std::make_unique','unique_ptr','make_unique','<memory>'], 'unique_ptr владеет ресурсом единолично; его можно перемещать, но нельзя копировать.',CPP+'unique.ptr'],
    ['cpp','stdlib','std::unordered_map',['std::unordered_map','unordered_map','<unordered_map>','unordered_map::find','unordered_map::contains'], 'Порядок обхода не определён. operator[] вставляет отсутствующий ключ; для проверки наличия без вставки используйте find() или contains() в C++20.',CPP+'unord.map'],
    ['cpp','stdlib','std::filesystem',['std::filesystem','std::filesystem::path','<filesystem>','directory_iterator'], 'C++17. Для обработки обычных ошибок без исключений используйте перегрузки с std::error_code там, где они есть.',CPP+'filesystems'],
    ['cpp','stdlib','std::chrono',['std::chrono','<chrono>','steady_clock','duration_cast','system_clock'], 'Для измерения длительности подходит монотонный steady_clock; system_clock относится к календарному времени и может корректироваться.',CPP+'time.clock.steady'],
    ['cpp','stdlib','std::from_chars',['std::from_chars','from_chars','<charconv>','std::to_chars'], 'C++17. Проверяйте ec и ptr: успешный разбор префикса не означает, что разобрана вся строка. from_chars не пропускает начальные пробелы.',CPP+'charconv.from.chars'],
    ['cpp','stdlib','std::jthread',['std::jthread','jthread','std::stop_token','stop_token'], 'C++20. Деструктор joinable jthread запрашивает остановку и ждёт завершения. Остановка кооперативная: задача должна реагировать на stop_token.',CPP+'thread.jthread.class'],
    ['cpp','stdlib','std::lock_guard',['std::lock_guard','<mutex>','std::mutex','std::scoped_lock'], 'Объект lock_guard захватывает mutex на время жизни объекта и освобождает его при выходе из области видимости. Дайте объекту имя.',CPP+'thread.lock.guard'],
    ['cpp','stdlib','std::array',['std::array','<array>','std::array::size'], 'std::array<T,N> хранит фиксированное число элементов N, заданное типом. Не путайте size() контейнера с возможностью увеличения.',CPP+'array'],

    ['java','stdlib','ArrayList',['ArrayList','java.util.ArrayList','ArrayList.ensureCapacity'], 'ArrayList — изменяемый список с индексным доступом. ensureCapacity() резервирует ёмкость, но не добавляет элементы и не меняет size().',JAVA+'util/ArrayList.html'],
    ['java','stdlib','HashMap',['HashMap','java.util.HashMap','Map.computeIfAbsent','getOrDefault'], 'HashMap не гарантирует порядок обхода и не синхронизирован. getOrDefault() не добавляет ключ; computeIfAbsent() может сохранить вычисленное ненулевое значение.',JAVA+'util/HashMap.html'],
    ['java','stdlib','LinkedHashMap',['LinkedHashMap','java.util.LinkedHashMap','removeEldestEntry'], 'LinkedHashMap сохраняет порядок вставки по умолчанию. Конструктор с accessOrder=true использует порядок доступа.',JAVA+'util/LinkedHashMap.html'],
    ['java','stdlib','Files / Path',['java.nio.file.Files','java.nio.file.Path','Path.of','Files.readString','Files.writeString','Files.lines'], 'Files.readString/writeString по умолчанию используют UTF-8. Поток из Files.lines() нужно закрывать, например try-with-resources.',JAVA+'nio/file/Files.html'],
    ['java','stdlib','Stream',['java.util.stream.Stream','Stream.filter','Stream.map','Stream.toList','Collectors.toList'], 'Stream используется один раз; filter/map ленивы до терминальной операции. Stream.toList() возвращает неизменяемый список.',JAVA+'util/stream/Stream.html'],
    ['java','stdlib','Optional',['java.util.Optional','Optional.ofNullable','Optional.orElse','Optional.orElseGet','Optional'], 'ofNullable(null) даёт пустой Optional. Значение для orElse вычисляется сразу, а поставщик в orElseGet вызывается только при отсутствии значения.',JAVA+'util/Optional.html'],
    ['java','stdlib','CompletableFuture',['CompletableFuture','java.util.concurrent.CompletableFuture','thenCompose','thenApplyAsync','CompletableFuture.allOf'], 'thenCompose объединяет шаги, когда функция сама возвращает CompletionStage; thenApply подходит для преобразования обычного результата.',JAVA+'util/concurrent/CompletableFuture.html'],
    ['java','stdlib','ExecutorService',['ExecutorService','java.util.concurrent.ExecutorService','Executors.newFixedThreadPool','ExecutorService.shutdown'], 'ExecutorService принимает задачи через submit(); Future позволяет получить результат. Завершайте пул после использования, чтобы освободить ресурсы.',JAVA+'util/concurrent/ExecutorService.html'],
    ['java','stdlib','HttpClient',['java.net.http.HttpClient','HttpClient','HttpRequest','HttpResponse','BodyHandlers'], 'Стандартный java.net.http появился в Java 11. send() блокирует, sendAsync() возвращает CompletableFuture. Указывайте тайм-аут, проверяйте код ответа.', 'https://docs.oracle.com/en/java/javase/21/docs/api/java.net.http/java/net/http/HttpClient.html'],
    ['java','stdlib','Pattern / Matcher',['java.util.regex.Pattern','java.util.regex.Matcher','Pattern.compile','Matcher.matches','Matcher.find'], 'matches() проверяет полное совпадение, find() ищет следующее совпадение подстроки. Обратный слеш экранируется и в строковом литерале Java.',JAVA+'util/regex/Matcher.html'],
    ['java','stdlib','LocalDate',['java.time.LocalDate','LocalDate','LocalDate.parse','LocalDate.plusDays'], 'LocalDate хранит дату без времени и зоны; plusDays() возвращает новый объект. Для абсолютного момента нужен другой тип, например Instant.',JAVA+'time/LocalDate.html'],
    ['java','stdlib','BigDecimal',['java.math.BigDecimal','BigDecimal','RoundingMode','BigDecimal.valueOf'], 'Для точных десятичных значений принимайте исходную строку. При делении с неограниченной периодической дробью задайте масштаб/режим округления.',JAVA+'math/BigDecimal.html'],

    ['java','fabric','Fabric Loader / ModInitializer',['fabric mod','fabric loader','fabric api','fabricmc','fabric','fabric.mod.json','ModInitializer','ClientModInitializer'], 'Общий ModInitializer и клиентский ClientModInitializer разделяйте. Проверяйте версию Minecraft, загрузчика и сопоставления имён проекта; клиентские классы не загружайте на dedicated server.',F+'getting-started/project-structure'],
    ['java','fabric','Fabric Events',['fabric events','fabric event','UseEntityCallback','ServerTickEvents','net.fabricmc.fabric.api.event.Event'], 'Подписывайте callback через register() на событие Fabric API. Тип аргументов, возвращаемое значение и сторона исполнения зависят от конкретного события.',F+'events'],
    ['java','fabric','Fabric item registration',['fabric items','fabric item','fabric item registry','fabric registry','BuiltInRegistries.ITEM','Registries.ITEM'], 'Регистрируйте предмет с собственным идентификатором мода. Имена классов реестра и параметры конструктора сверяйте с документацией для версии Minecraft и mappings.',F+'items/first-item'],
    ['java','fabric','Fabric networking',['fabric networking','CustomPacketPayload','PayloadTypeRegistry','ServerPlayNetworking','ClientPlayNetworking'], 'Регистрируйте типы пакетов для нужного направления. Для C2S проверяйте входные данные и полномочия на сервере, не доверяйте состоянию клиента.',F+'networking'],
    ['java','fabric','Fabric commands',['fabric commands','fabric command','CommandRegistrationCallback','fabric brigadier'], 'Для серверных команд используйте подходящий callback регистрации и Brigadier; права и допустимость аргументов проверяйте на сервере.',F+'commands/basics'],

    ['java','paper','Paper / plugin.yml',['papermc','paper plugin','paper api','paper','bukkit','spigot','plugin.yml','JavaPlugin'], 'Для обычного плагина укажите main, name и version в plugin.yml. Главный класс наследует JavaPlugin; регистрируйте компоненты в onEnable().',P+'plugin-yml/'],
    ['java','paper','Paper event listeners',['paper event','paper events','bukkit event','EventHandler','registerEvents','org.bukkit.event.Listener'], 'Обработчики Bukkit/Paper помечаются @EventHandler в классе Listener. Регистрируйте Listener через PluginManager.registerEvents(listener, plugin).',P+'api/event-api/listeners/'],
    ['java','paper','Paper scheduler',['paper scheduler','bukkit scheduler','BukkitScheduler','runTaskTimer','runTaskAsynchronously'], 'Асинхронные задачи подходят для блокирующего I/O, но не для обращения к небезопасному состоянию мира. Используйте подходящий планировщик сервера.',P+'scheduler/'],
    ['java','paper','Paper command API',['paper command','paper commands','paper brigadier','LifecycleEvents.COMMANDS','paper command api'], 'Команды Paper на Brigadier регистрируйте по lifecycle API, соответствующему целевой версии Paper. Проверки прав выполняйте на серверной стороне.',P+'command-api/basics/registration/'],
    ['java','paper','Paper PersistentDataContainer',['PersistentDataContainer','PersistentDataType','getPersistentDataContainer','paper persistent data'], 'Храните данные плагина под собственным NamespacedKey и используйте тот же PersistentDataType при записи и чтении.',P+'pdc/'],

    ['any','telegram','Telegram Bot API',['telegram bot','telegram bot api','телеграм бот','бот в телеграм','бот для телеграм','BotFather'], 'Бота создают через @BotFather. Запросы Bot API идут по HTTPS; храните токен в секретах конфигурации и исключайте его из исходников и логов.', 'https://core.telegram.org/bots/tutorial'],
    ['any','telegram','Telegram getUpdates',['telegram getupdates','getUpdates','telegram long polling','telegram polling','телеграм лонг поллинг'], 'Для long polling укажите timeout; после обработки обновлений передайте offset=last_update_id+1. getUpdates недоступен при активном webhook.',T+'getupdates'],
    ['any','telegram','Telegram setWebhook',['telegram webhook','setWebhook','deleteWebhook','X-Telegram-Bot-Api-Secret-Token'], 'Укажите HTTPS URL и secret_token, проверяйте X-Telegram-Bot-Api-Secret-Token. Webhook и getUpdates одновременно не работают.',T+'setwebhook'],
    ['any','telegram','Telegram sendMessage',['telegram sendmessage','sendMessage','telegram message','telegram сообщение'], 'sendMessage требует chat_id и text. Если включён parse_mode, экранируйте данные пользователя по правилам выбранного режима.',T+'sendmessage'],
    ['any','telegram','Telegram inline keyboard',['telegram inline keyboard','InlineKeyboardMarkup','InlineKeyboardButton','answerCallbackQuery','telegram callback query'], 'callback_data у inline-кнопки — 1–64 байта. На callback_query вызывайте answerCallbackQuery, чтобы клиент перестал показывать ожидание.',T+'inlinekeyboardbutton']
  ];

  function normalize(value) {
    return typeof value === 'string' ? value.normalize('NFKC').toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim() : '';
  }

  function langOf(value) {
    const key = normalize(value);
    if (/^(python(?:\s*3(?:\.\d+)?)?|py|питон|пайтон)$/.test(key)) return 'python';
    if (/^(cpp|cxx|c\+\+(?:(?:\s*|-)(?:17|20|23))?|си\+\+)$/.test(key)) return 'cpp';
    if (/^(java(?:[ -]?\d+)?|jdk(?:[ -]?\d+)?|джава|fabric|papermc|paper|bukkit|spigot)$/.test(key)) return 'java';
    return '';
  }

  const escapeRegex = (s) => s.replace(/[.*+?^\${}()|[\]\\]/g, '\\$&');
  const entries = Object.freeze(data.map(([language, group, name, aliases, hint, source]) =>
    Object.freeze({language, group, name, aliases:Object.freeze(aliases.slice()), hint, source})));
  const index = entries.map((entry, order) => ({
    entry, order,
    aliases: Array.from(new Set(entry.aliases.map(normalize))).map((alias) => ({
      alias,
      pattern: new RegExp('(?:^|[^\\p{L}\\p{N}_])' + escapeRegex(alias) + '(?=$|[^\\p{L}\\p{N}_])', 'u')
    }))
  }));

  const telegramContext = /(?:^|[^\p{L}\p{N}_])(?:telegram|телеграм(?:м)?|bot api|ботфазер|botfather)(?=$|[^\p{L}\p{N}_])/u;
  const genericTelegram = new Set(['sendmessage','getupdates','setwebhook','deletewebhook']);

  function lookup(language, query, limit = 3) {
    const lang = langOf(language);
    const requested = normalize(language);
    const text = normalize(typeof query === 'string' ? query.slice(0, 8000) : '');
    const count = Number.isFinite(limit) ? Math.max(0, Math.min(12, Math.trunc(limit))) : 3;
    if (!text || count === 0) return [];
    const hints = [];
    const isTelegram = telegramContext.test(text) || requested === 'telegram';
    const isMinecraft = /minecraft|майнкрафт|papermc|bukkit|spigot|fabricmc/u.test(text);
    for (const {entry,aliases,order} of index) {
      if (entry.language !== 'any' && (lang ? entry.language !== lang : requested !== '')) continue;
      let best = 0, matches = 0;
      for (const {alias,pattern} of aliases) {
        if (entry.group === 'telegram' && genericTelegram.has(alias) && !isTelegram && text !== alias) continue;
        if ((alias === 'paper' || alias === 'fabric') && text !== alias && requested !== alias && !isMinecraft) continue;
        if (!pattern.test(text)) continue;
        matches++;
        best = Math.max(best, alias.length + (/[:<.]/.test(alias) ? 8 : 0));
      }
      if (matches) hints.push({entry, order, score: best + Math.min(6, matches - 1) + (entry.language === lang ? 6 : 0)});
    }
    hints.sort((a,b) => b.score - a.score || a.order - b.order);
    return hints.slice(0,count).map(({entry}) => entry);
  }

  function context(language, query) {
    const max = 1000;
    const header = 'Справка по совпавшим API (проверяй версию проекта):';
    const lines = [];
    let length = header.length;
    for (const entry of lookup(language, query)) {
      const line = '- ' + entry.name + ': ' + entry.hint + ' [' + entry.source + ']';
      if (length + 1 + line.length > max) break;
      lines.push(line);
      length += 1 + line.length;
    }
    return lines.length ? [header].concat(lines).join('\n') : '';
  }

  const api = Object.freeze({entries, lookup, context});
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ScaryLibrary = api;
}(typeof globalThis === 'object' ? globalThis : this));
