# encoding: utf-8
# Anil Web — proyecto de prueba de la Etapa 1.
# 100% propio: no usa RTP ni ningún archivo con copyright.
# Muestra texto, un sprite que se mueve con las flechas, FPS, versión de Ruby
# y prueba guardar/cargar un archivo (igual que hace Essentials con las partidas).

# Como un juego RGSS1 que pide 40: con "syncToRefreshrate" en mkxp.json (como Essentials v21 y Añil)
# en escritorio igual corre a 60, y la compatibilidad web hace lo mismo.
Graphics.frame_rate = 40

# --- Imitación mínima de Essentials v21: las piezas que ajusta la compatibilidad web (sección 12) ---
#     Scene_Map#call_menu (B solo no abre el menú; «Menú» sí), Game_Player#can_run? (B mantenido corre),
#     la opción «Modo ahorro (web)» (MenuHandlers + EnumOption) y el perfil del mapa (updateMaps/updateSpritesets).
class Game_Temp_Prueba
  attr_accessor :menu_calling, :menu_beep, :followers, :in_menu
end
$game_temp = Game_Temp_Prueba.new

class Scene_Map
  def call_menu
    $game_temp.menu_calling = false
    $prueba_abrir_menu = true
  end

  def update
    updateMaps
    updateSpritesets
  end

  def updateMaps; end

  def updateSpritesets; end
end

class Game_Player
  def can_run?
    (0 == 1) ^ Input.press?(Input::A) # Essentials: ($PokemonSystem.runstyle == 1) ^ Input.press?(Input::ACTION)
  end

  # Acompañantes (sección 15): como Game_Player#update de Essentials v21, que les da la orden de seguir al
  # jugador solo si recién empezó un paso y sigue en curso. Un paso :corto empieza y termina en el mismo
  # cuadro (corriendo con el turbo de Añil, cuando el cuadro dura más de 17,7 ms).
  def prueba_paso(tipo)
    @prueba_paso = tipo
  end

  def moving?
    @prueba_moviendo == true
  end

  def jumping?
    false
  end

  def increase_steps
    @prueba_pasos = (@prueba_pasos || 0) + 1
  end

  def update
    empezo = !@prueba_paso.nil?
    @prueba_moviendo = (@prueba_paso == :largo)
    @prueba_paso = nil
    increase_steps if empezo
    $game_temp.followers.move_followers if empezo && moving?
    $game_temp.followers.update
  end
end

class Game_FollowerFactory
  attr_reader :prueba_ordenes

  def initialize
    @prueba_ordenes = 0
  end

  def move_followers
    @prueba_ordenes += 1
  end

  def update; end
end

class EnumOption
  def initialize(*_args); end
end

module MenuHandlers
  @@handlers = {}
  def self.add(menu, option, hash)
    (@@handlers[menu] ||= {})[option] = hash
  end

  def self.get(menu, option)
    (@@handlers[menu] || {})[option]
  end

  def self.each(menu)
    (@@handlers[menu] || {}).each { |o, h| yield o, h }
  end
end

def anil_now
  Process.clock_gettime(Process::CLOCK_MONOTONIC)
rescue StandardError
  Time.now.to_f
end

def anil_check
  r = yield
  "OK #{r}".strip
rescue Exception => e
  "ERROR #{e.class}: #{e.message}"[0, 70]
end

SAVE_DIR  = (defined?(System) && System.respond_to?(:data_directory)) ? System.data_directory.to_s : ""
SAVE_FILE = SAVE_DIR + "PruebaAnil.rxdata"

# --- Prueba de archivo: contar arranques (si sube al recargar, el guardado persiste) ---
save = { boots: 0, x: 304, y: 300, ball_x: 0, ball_dx: 4, saved_at: nil }
load_status = anil_check do
  if File.exist?(SAVE_FILE)
    data = File.open(SAVE_FILE, "rb") { |f| Marshal.load(f) }
    save.merge!(data) if data.is_a?(Hash)
    "(leído)"
  else
    "(no existía, primer arranque)"
  end
end
save[:boots] += 1
write_status = anil_check do
  File.open(SAVE_FILE, "wb") { |f| Marshal.dump(save, f) }
  "(escrito)"
end

# --- Información del motor ---
INFO = []
INFO << "Ruby #{RUBY_VERSION} p#{RUBY_PATCHLEVEL} (#{RUBY_RELEASE_DATE}) #{RUBY_PLATFORM}"
INFO << "System.platform: " + anil_check { System.platform } +
        "   libretro?: " + anil_check { System.is_libretro? }
INFO << "Carpeta de datos: " + anil_check { SAVE_DIR.inspect }
INFO << "Fiber: " + anil_check { Fiber.new { Fiber.yield 42 }.resume } +
        "   Zlib: " + anil_check { Zlib::Inflate.inflate(Zlib::Deflate.deflate("ok")) }
INFO << "Win32API: " + anil_check { Win32API.new("user32", "GetSystemMetrics", "i", "i").call(0) }
INFO << "Game.ini vía Win32API: " + anil_check {
  buf = "\0" * 64
  n = Win32API.new("kernel32", "GetPrivateProfileString", "pppplp", "l").call("Game", "Title", "", buf, 64, ".\\Game.ini")
  buf[0, n].inspect
}
INFO << "HTTPLite (sin red): " + anil_check { HTTPLite.get("https://example.com/") }
INFO << "HTTPLite con rescue MKXPError: " + anil_check {
  begin
    HTTPLite.get("https://example.com/")
    raise "no falló"
  rescue MKXPError => e
    "atrapado (#{e.class})"
  end
}
INFO << "HTTPLite::JSON (mkxp.json con comentarios): " + anil_check {
  c = HTTPLite::JSON.parse(File.read("mkxp.json"))
  raise "dio #{c.inspect}" unless c["vsync"] == true && c["syntaxTransform"] == 0
  "vsync=#{c['vsync']}"
}
INFO << "Datos grandes (load_data): " + anil_check {
  w = Time.now
  d = load_data("Data/PruebaGrande.rxdata")
  raise "distinto" unless d.size == 40_000 && d[-1][1] == "animación 40000"
  format("leídos en %.2f s", Time.now - w)
}
# Como hace Essentials con los plugins: descomprimir y evaluar Data/PluginScripts.rxdata
INFO << "Plugin online (socket falso): " + anil_check {
  load_data("Data/PluginScripts.rxdata").each do |name, _meta, files|
    files.each { |f, z| eval(Zlib::Inflate.inflate(z).force_encoding("UTF-8"), TOPLEVEL_BINDING, "[#{name}] #{f}") }
  end
  PruebaOnline.conectar
}
INFO << "caller con argumentos: " + anil_check { PRUEBA_CALLER.include?("online.rb") ? "da #{PRUEBA_CALLER[/[^\/]*\z/]}" : raise("dio #{PRUEBA_CALLER.inspect}") }
# Como el cartel de error de Essentials: espera activa con System.uptime sin Graphics.update.
# En el motor web el reloj de cuadros no avanza dentro de un cuadro (antes se colgaba acá).
INFO << "Espera sin cuadros (System.uptime): " + anil_check {
  t = System.uptime
  w = Time.now
  until System.uptime - t >= 0.3
    Input.update
    raise "el reloj no avanzó en 5 s" if Time.now - w > 5
  end
  format("terminó en %.1f s", Time.now - w)
}
INFO << "Cuadros por segundo (syncToRefreshrate): " + anil_check {
  raise "frame_rate #{Graphics.frame_rate}" unless Graphics.frame_rate == 60
  Graphics.frame_rate
}
# Las Opciones de Essentials cambian Graphics.scale: en la web achicaba la imagen
INFO << "Graphics.scale sin efecto: " + anil_check {
  s0 = Graphics.scale
  Graphics.scale = 2
  raise "cambió a #{Graphics.scale}" unless Graphics.scale == s0
  "sigue en #{s0}"
}
# Ruby 3.2 quitó File.exists? (Añil lo usa en la escena de combate; escritorio trae Ruby 3.1). El motor
# las trae ocultas (sin "syntaxTransform"): la precarga las vuelve a mostrar.
INFO << "Ruby 3.1 (File.exists?, Fixnum): " + anil_check {
  raise "no" unless File.exists?("Game.ini") && Dir.exists?("Data") && FileTest.exists?("Game.ini") &&
                    1.is_a?(Fixnum) && (5 =~ /x/).nil?
  "sí"
}
INFO << "Leer: #{load_status}   Escribir: #{write_status}"

def anil_log(msg)
  $stdout.puts("[juego] #{msg}")
  $stdout.flush
rescue StandardError
  nil
end
INFO.each { |l| anil_log(l) }
anil_log("Arranques: #{save[:boots]}")

# --- Pantalla ---
Font.default_size = 18 if Font.respond_to?(:default_size=)

bg = Sprite.new
bg.bitmap = Bitmap.new(640, 480)
bg.bitmap.fill_rect(0, 0, 640, 480, Color.new(20, 30, 70))
bg.bitmap.fill_rect(0, 0, 640, 26, Color.new(60, 90, 170))
bg.bitmap.font.size = 20
bg.bitmap.draw_text(8, 2, 624, 22, "Anil Web — prueba del motor (Etapa 1)")

text = Sprite.new
text.bitmap = Bitmap.new(640, 300)
text.y = 30
text.z = 10

def make_block(w, h, color, border)
  b = Bitmap.new(w, h)
  b.fill_rect(0, 0, w, h, border)
  b.fill_rect(3, 3, w - 6, h - 6, color)
  b
end

player = Sprite.new
player.bitmap = make_block(32, 32, Color.new(255, 210, 40), Color.new(255, 255, 255))
player.x = save[:x]
player.y = save[:y]
player.z = 50

ball = Sprite.new
ball.bitmap = make_block(16, 16, Color.new(80, 220, 120), Color.new(20, 90, 40))
ball.x = save[:ball_x] || 0
ball.y = 440
ball.z = 40
ball_dx = save[:ball_dx] || 4

stress = []
stress_bitmap = make_block(16, 16, Color.new(200, 80, 200), Color.new(90, 20, 90))
message = "Flechas: mover · mantener B: correr · Menú: guardar/cargar · A: elegir"

# --- Menú de pausa (como en Essentials v21: BACK (Input::B) lo abre en el mapa y lo cierra, USE (C) elige;
#     ACTION (Input::A) mantenido = correr. En la web, como en Game Boy: en el mapa B
#     no lo abre (lo abre «Menú») y mantenido corre) ---
MENU_ITEMS = ["Guardar partida", "Cargar partida", "300 sprites (prueba)", "Cerrar menú"]
menu = Sprite.new
menu.bitmap = Bitmap.new(260, MENU_ITEMS.size * 30 + 20)
menu.x = 640 - 270
menu.y = 36
menu.z = 100
menu.visible = false
menu_index = 0

draw_menu = lambda do
  b = menu.bitmap
  b.clear
  b.fill_rect(0, 0, b.width, b.height, Color.new(255, 255, 255))
  b.fill_rect(2, 2, b.width - 4, b.height - 4, Color.new(30, 40, 90))
  b.font.size = 20
  MENU_ITEMS.each_with_index do |item, i|
    y = 10 + i * 30
    if i == menu_index
      b.fill_rect(8, y, b.width - 16, 28, Color.new(80, 110, 200))
      b.font.color = Color.new(255, 230, 120)
    else
      b.font.color = Color.new(255, 255, 255)
    end
    b.draw_text(18, y + 2, b.width - 36, 24, item)
  end
end

do_save = lambda do
  save[:x] = player.x
  save[:y] = player.y
  save[:ball_x] = ball.x
  save[:ball_dx] = ball_dx
  save[:saved_at] = Time.now.strftime("%H:%M:%S")
  Audio.se_play("Audio/SE/guardar", 80) rescue nil
  r = "Guardar partida: " + anil_check do
    File.open(SAVE_FILE, "wb") { |f| Marshal.dump(save, f) }
    "posición #{save[:x]},#{save[:y]} · pelota #{save[:ball_x]} a las #{save[:saved_at]}"
  end
  anil_log(r)
  r
end

do_load = lambda do
  Audio.se_play("Audio/SE/cargar", 80) rescue nil
  r = "Cargar partida: " + anil_check do
    data = File.open(SAVE_FILE, "rb") { |f| Marshal.load(f) }
    player.x = data[:x]
    player.y = data[:y]
    ball.x = data[:ball_x] if data[:ball_x] # partidas viejas no tenían la pelota
    ball_dx = data[:ball_dx] if data[:ball_dx]
    "posición #{data[:x]},#{data[:y]} · pelota #{data[:ball_x] || '-'} (guardada #{data[:saved_at] || '-'})"
  end
  anil_log(r)
  r
end

toggle_stress = lambda do
  if stress.empty?
    300.times do |i|
      s = Sprite.new
      s.bitmap = stress_bitmap
      s.x = (i * 37) % 640
      s.y = 330 + (i * 13) % 100
      s.z = 20
      stress << s
    end
  else
    stress.each(&:dispose)
    stress.clear
  end
  "Sprites extra: #{stress.size}"
end

scene_map = Scene_Map.new
game_player = Game_Player.new
PRUEBA_TECLAS = { Input::X => "Tecla A (Input::X)", Input::Y => "Tecla S (Input::Y)",
                  Input::Z => "Tecla D (Input::Z)", Input::R => "Tecla W (Input::R)" }.freeze
prueba_teclas = {}

# Tiles rápidos de la compatibilidad (sección 13): solo se prueban si el juego trae el TilemapRenderer
# oficial de Essentials v21.1, que el CI agrega al .zip privado (0_prueba_tiles.rb). Va antes de la primera
# línea de FPS y solo en el 1er arranque: tarda unos segundos sin dibujar, y la prueba automática recién toca
# botones después de esa línea. La precarga activa los tiles rápidos en el primer cuadro.
if save[:boots] == 1
  Graphics.update
  anil_log("Tiles rápidos: #{PruebaTiles.run}")
end

# Tirones (sección 14 de la precarga): un cuadro de 0,2 s con un load_data adentro tiene que quedar anotado
# en el log («tirón de … ms en …: load_data 1 (…)»).
tiron = anil_check {
  raise "la precarga no lo tiene" unless defined?(AnilWeb) && AnilWeb.respond_to?(:lf_end)
  Graphics.update # (este cuadro puede anotar el tirón de la prueba de tiles de antes)
  AnilWeb.instance_variable_set(:@lf_t, -10.0) # (como mucho una línea por segundo: que esta no se saltee)
  n0 = AnilWeb.instance_variable_get(:@lf_n)
  w = AnilWeb.wall # (el reloj monotónico no avanza dentro de un cuadro en el motor web)
  load_data("Data/PluginScripts.rxdata")
  nil while AnilWeb.wall - w < 0.2
  Graphics.update
  raise "no lo anotó" unless AnilWeb.instance_variable_get(:@lf_n) == n0 + 1
  "anotado"
}
anil_log("Tirones anotados: #{tiron}")

# Acompañante con turbo (sección 15 de la precarga): un paso que empieza y termina en el mismo
# Game_Player#update igual tiene que darle al Pokémon que sigue al jugador la orden de seguirlo; un paso
# de varios cuadros, una sola orden (la de Essentials), y sin paso, ninguna.
acomp = anil_check {
  raise "la precarga no lo tiene" unless defined?(AnilWeb) && AnilWeb.respond_to?(:follower_quick_step)
  f = $game_temp.followers = Game_FollowerFactory.new
  gp = $game_player = Game_Player.new
  gp.prueba_paso(:corto)
  gp.update
  raise "paso de un cuadro: #{f.prueba_ordenes} órdenes" unless f.prueba_ordenes == 1
  gp.prueba_paso(:largo)
  gp.update
  raise "paso de varios cuadros: #{f.prueba_ordenes - 1} órdenes" unless f.prueba_ordenes == 2
  gp.update
  raise "sin paso: #{f.prueba_ordenes - 2} órdenes" unless f.prueba_ordenes == 2
  "1 orden por paso"
}
$game_temp.followers = $game_player = nil
anil_log("Acompañante con turbo: #{acomp}")

frames = 0
fps = 0.0
t0 = anil_now
redraw = true
reloj_ant = System.uptime

loop do
  Graphics.update
  Input.update
  # Pausa del menú del emulador: al reanudar, el reloj del juego no tendría que saltar todo lo que duró la pausa.
  reloj = System.uptime
  anil_log(format("Salto del reloj: %.1f s en un cuadro", reloj - reloj_ant)) if reloj - reloj_ant > 1.0
  reloj_ant = reloj

  if menu.visible
    if Input.repeat?(Input::DOWN)
      menu_index = (menu_index + 1) % MENU_ITEMS.size
      draw_menu.call
    elsif Input.repeat?(Input::UP)
      menu_index = (menu_index - 1) % MENU_ITEMS.size
      draw_menu.call
    elsif Input.trigger?(Input::B)
      menu.visible = false
    elsif Input.trigger?(Input::C)
      case menu_index
      when 0 then message = do_save.call
      when 1 then message = do_load.call
      when 2 then message = toggle_stress.call
      end
      menu.visible = false
      redraw = true
    end
  else
    running = game_player.can_run? # Essentials v21: mantener ACTION = correr (en la web, también B)
    speed = running ? 8 : 4
    player.x -= speed if Input.press?(Input::LEFT)
    player.x += speed if Input.press?(Input::RIGHT)
    player.y -= speed if Input.press?(Input::UP)
    player.y += speed if Input.press?(Input::DOWN)
    player.x = [[player.x, 0].max, 640 - 32].min
    player.y = [[player.y, 30].max, 480 - 32].min
    moving = Input.press?(Input::LEFT) || Input.press?(Input::RIGHT) || Input.press?(Input::UP) || Input.press?(Input::DOWN)
    if running && moving && Input.press?(Input::B) && !Input.press?(Input::A) && !$prueba_b_corre
      $prueba_b_corre = true
      anil_log("Mapa: B mantenido corre: OK")
    end
    scene_map.update
    # Essentials (Scene_Map#update): BACK sin caminar pide el menú y call_menu lo abre
    $game_temp.menu_calling = true if Input.trigger?(Input::B) && !moving
    if $game_temp.menu_calling
      $prueba_abrir_menu = false
      scene_map.call_menu
      if $prueba_abrir_menu
        menu_index = 0
        draw_menu.call
        menu.visible = true
        if Input.press?(Input::SHIFT) && !$prueba_menu_log
          $prueba_menu_log = true
          anil_log("Mapa: «Menú» abre el menú: OK")
        end
      elsif !$prueba_b_log
        $prueba_b_log = true
        anil_log("Mapa: B solo no abre el menú: OK")
      end
    end
  end

  ball.x += ball_dx
  ball_dx = -ball_dx if ball.x <= 0 || ball.x >= 640 - 16

  stress.each_with_index do |s, i|
    s.x = (s.x + 1 + i % 3) % 640
  end

  if $prueba_hilo && !$prueba_hilo_visto
    $prueba_hilo_visto = true
    anil_log("Hilo con sleep (como Box Auto-Sort): #{$prueba_hilo} a los #{Graphics.frame_count} cuadros")
  end
  # Botón de la página «⏩» (Input::L = AUX1, el turbo de Añil)
  if Input.trigger?(Input::L) && !$prueba_l
    $prueba_l = true
    anil_log("Botón ⏩ (Input::L, turbo de Añil): OK")
  end
  # Teclas de Añil en la página: [A] [S] [D] [W]
  PRUEBA_TECLAS.each do |k, name|
    next unless Input.trigger?(k) && !prueba_teclas[k]
    prueba_teclas[k] = true
    anil_log("#{name}: OK")
  end
  # Opción «Modo ahorro (web)» que agrega la compatibilidad: 30 cuadros por segundo y vuelta a 60
  if !$prueba_ahorro && Graphics.frame_count > 90
    $prueba_ahorro = true
    anil_log("Modo ahorro (opción de la web): " + anil_check {
      h = MenuHandlers.get(:options_menu, :anil_web_saver) or raise "no está en Opciones"
      h["set_proc"].call(1, nil)
      fr1 = Graphics.frame_rate
      h["set_proc"].call(0, nil)
      fr0 = Graphics.frame_rate
      raise "#{fr1} → #{fr0}" unless fr1 == 30 && fr0 == 60
      "#{fr1} → #{fr0}"
    })
  end

  frames += 1
  now = anil_now
  if now - t0 >= 1.0
    fps = frames / (now - t0)
    anil_log(format("FPS %.1f · sprites extra %d · cuadrado %d,%d", fps, stress.size, player.x, player.y)) if Graphics.frame_count % 300 < 60
    frames = 0
    t0 = now
    redraw = true
  end

  next unless redraw
  redraw = false
  b = text.bitmap
  b.clear
  b.font.size = 18
  b.font.color = Color.new(255, 255, 255)
  y = 0
  INFO.each do |line|
    b.draw_text(8, y, 624, 22, line)
    y += 22
  end
  y += 6
  b.font.color = Color.new(255, 230, 120)
  b.draw_text(8, y, 624, 22, format("FPS: %.1f (objetivo %d)   Sprites extra: %d", fps, Graphics.frame_rate, stress.size))
  y += 22
  b.draw_text(8, y, 624, 22, "Arranques: #{save[:boots]}  (si sube al recargar la página, las partidas persisten)")
  y += 22
  b.draw_text(8, y, 624, 22, "Cuadrado: #{player.x},#{player.y}   Frames totales: #{Graphics.frame_count}")
  y += 28
  b.font.color = Color.new(255, 255, 255)
  b.draw_text(8, y, 624, 22, message)
end
