package termextract

type stopWordList struct {
	// never are words no term holds: pronouns, conjunctions, auxiliaries, and the everyday verbs
	// and adjectives of software texts.
	never string
	// notAtEdge are words that join the parts of a term, as in "terms of service".
	notAtEdge string
}

var stopWordLists = map[string]stopWordList{
	"en": {
		notAtEdge: `of`,
		never: `a an the and or but nor so yet if then else than as at by for from in into on onto to up down out off over
under with without within about above below after before again against between during through until upon via per
i me my mine myself we us our ours ourselves you your yours yourself he him his she her hers it its itself they them
their theirs this that these those who whom whose which what when where why how
am is are was were be been being have has had having do does did doing done will would shall should can could may
might must ought not no yes cannot can't don't doesn't didn't won't wouldn't isn't aren't wasn't weren't haven't
hasn't hadn't shouldn't couldn't it's i'm i've i'll you're you've you'll we're we've we'll they're they've that's
there's here's what's let's
all any both each every few more most other others some such only own same too very just also still already even ever
never always often sometimes here there now soon later once again another either neither much many less least
one two three four five six seven eight nine ten first second third last next previous new old
click tap press select choose enter type open close see view show hide add remove delete edit change update create
make made making use used using get got getting give given go goes going gone come take taken put set let keep want
need needs help try trying please sure ok okay thanks thank sorry welcome hello hi oops
saved saving cancel submit failed fail load loaded loading run running changed updated added removed deleted
created selected hidden shown back unable real plus supported active approved
save cancel submit continue confirm learn read find found look looking start started stop work works working
allow allowed enable enabled disable disabled include includes included contain contains require required
send sent receive received check checked know like want wants happen happens happened
able available sure easy easily good great best better well right left top bottom big small high low full empty long
short different various several certain possible currently current recently successfully automatically directly
something anything nothing everything someone anyone everyone thing things way ways lot bit kind sort
because however although though while since unless whether therefore instead rather
etc eg ie vs today tomorrow yesterday`,
	},
	"de": {
		notAtEdge: ``,
		never: `der die das den dem des ein eine einen einem einer eines kein keine keinen keiner und oder aber doch sondern
denn weil wenn als ob dass wie so also auch nur noch schon sehr mehr ich du er sie es wir ihr mich dich sich uns euch
ihm ihn ihnen mein meine meinen dein deine deinen deiner deinem sein seine seinen ihre ihren ihrem ihrer ihres unser
unsere unseren unserer euer eure dieser diese dieses diesen diesem jeder jede jedes jeden alle allen alles viele einige
andere anderen was wer wo wann warum welche welcher welches hier dort da dann nun jetzt immer nie wieder
bin bist ist sind war waren sei gewesen habe hast hat haben hatte hatten werde wird werden wurde wurden worden kann
kannst können könnte muss musst müssen soll sollen sollte will wollen möchte möchten darf dürfen mag
in im an am auf aus bei beim bis durch für gegen mit nach ohne seit über um unter von vom vor zu zum zur zwischen
während wegen nicht nichts ja nein bitte danke klicke klicken klick tippe tippen wähle wählen auswählen gib geben
eingeben öffne öffnen schließen anzeigen hinzufügen entfernen löschen bearbeiten ändern speichern abbrechen
erstellen verwenden verwende verwendet finde finden mehr weitere weiter zurück neu neue neuen neuer neues
erfolgreich möglich verfügbar heute morgen gestern eins zwei drei`,
	},
	"fr": {
		notAtEdge: `de du des d' à au aux en la le les l'`,
		never: `un une et ou mais donc or ni car que qui quoi dont où quand comment pourquoi si comme je tu il elle on nous vous
ils elles me te se moi toi lui leur leurs y mon ma mes ton ta tes son sa ses notre nos votre vos ce cet cette ces ça
cela ceci celui celle ceux c' j' m' t' s' n' qu' jusqu' lorsqu' puisqu'
suis es est sommes êtes sont étais était étaient été être ai as a avons avez ont avais avait avaient avoir eu sera
seront serait fait faire faites fais peut peuvent pouvez pouvons pouvoir doit doivent devez devoir veut voulez vouloir
dans par pour sur sous avec sans entre vers chez avant après pendant depuis contre selon ne pas plus moins très trop
aussi encore déjà toujours jamais bien mal tout toute tous toutes chaque quelque quelques plusieurs autre autres même
mêmes aucun aucune ici là alors ainsi oui non merci cliquez cliquer appuyez sélectionnez sélectionner choisissez
choisir saisissez saisir entrez ouvrir ouvrez fermer afficher ajouter ajoutez supprimer modifier enregistrer annuler
créer créez utiliser utilisez voir trouver veuillez nouveau nouvelle nouveaux nouvelles disponible
aujourd'hui demain hier deux trois`,
	},
	"es": {
		notAtEdge: `de del la el las los a en`,
		never: `un una unos unas y e o u pero sino que quien quienes cual cuales cuando donde como cómo qué quién cuándo dónde
porque por para con sin sobre entre hasta desde hacia según durante ante bajo tras contra al si sí no ni yo tú él
ella nosotros vosotros ellos ellas usted ustedes me te se nos os lo le les mi mis tu tus su sus nuestro nuestra
nuestros nuestras este esta esto estos estas ese esa eso esos esas aquel aquella
es son era eran fue fueron ser sido estoy está están estaba estar he has ha hemos han haber había hay hace hacer haz
puede pueden puedes poder debe deben debes deber quiere quieres querer tiene tienen tienes tener
más menos muy mucho mucha muchos muchas poco todo toda todos todas cada algún alguna algunos algunas otro otra otros
otras mismo misma ningún ninguna aquí allí ahora ya también solo sólo siempre nunca aún todavía gracias favor
haga clic pulsa pulse selecciona seleccione elige elija introduce introduzca abre abrir cerrar ver mostrar añade
añadir agregar eliminar editar cambiar guardar cancelar crear usar utilizar encontrar
nuevo nueva nuevos nuevas disponible hoy mañana ayer dos tres`,
	},
	"pt": {
		notAtEdge: `de do da dos das a o as os em`,
		never: `um uma uns umas e ou mas que quem qual quais quando onde como porque por para com sem sobre entre até desde
durante contra se não nem sim eu tu ele ela nós vós eles elas você vocês me te lhe lhes nos meu minha meus minhas teu
tua seu sua seus suas nosso nossa nossos nossas este esta isto estes estas esse essa isso esses essas aquele aquela
no na nos nas ao aos à às pelo pela pelos pelas num numa
é são era eram foi foram ser sido estou está estão estava estar tem têm ter tinha há haver faz fazer pode podem poder
deve devem dever quer querer mais menos muito muita muitos muitas pouco todo toda todos todas cada algum alguma alguns
algumas outro outra outros outras mesmo mesma nenhum nenhuma aqui ali agora já também só apenas sempre nunca ainda
obrigado obrigada favor clique toque selecione escolha digite insira abra abrir fechar ver mostrar adicione adicionar
remover excluir eliminar editar alterar salvar guardar cancelar criar usar utilizar encontrar
novo nova novos novas disponível hoje amanhã ontem dois três`,
	},
	"it": {
		notAtEdge: `di del dello della dei degli delle dell' d' a da la il lo i gli le l' in`,
		never: `un uno una un' e ed o ma se che chi cui quale quali quando dove come perché per con su tra fra non né sì no io
tu lui lei noi voi loro mi ti si ci vi me te ne mio mia miei mie tuo tua tuoi tue suo sua suoi sue nostro nostra nostri
nostre vostro vostra questo questa questi queste quest' quello quella quelli quelle quell' al allo alla ai agli alle
all' dal dallo dalla dai dagli dalle dall' nel nello nella nei negli nelle nell' sul sullo sulla sui sugli sulle sull'
sono sei è siamo siete era erano stato stata essere ho hai ha abbiamo avete hanno avere aveva fa fare può possono puoi
potere deve devono devi dovere vuole vuoi volere c' più meno molto molta molti molte poco tutto tutta tutti tutte ogni
qualche alcuni alcune altro altra altri altre stesso stessa nessun nessuno nessuna qui lì ora già anche solo sempre mai
ancora grazie clic fai clicca tocca seleziona selezionare scegli scegliere inserisci inserire apri aprire chiudi
chiudere vedi mostra mostrare aggiungi aggiungere rimuovi rimuovere elimina eliminare modifica modificare salva salvare
annulla annullare crea creare usa usare utilizza utilizzare trova trovare
nuovo nuova nuovi nuove disponibile oggi domani ieri due tre`,
	},
	"nl": {
		notAtEdge: `van`,
		never: `de het een en of maar want dus als dat die dit deze wie wat waar wanneer waarom hoe welke ik jij je u hij zij ze
wij we jullie mij me jou hem haar ons hun mijn jouw uw zijn onze ben bent is was waren geweest heb hebt heeft hebben
had hadden word wordt worden werd kan kunt kunnen kon moet moeten zal zult zullen zou wil wilt willen mag mogen
in op aan uit bij met naar om onder over tot tussen voor door zonder tegen na tijdens niet geen ja nee ook nog al meer
minder veel heel erg alle alles elke elk ieder andere ander zelf hier daar er nu dan altijd nooit weer te
klik klikken tik tikken selecteer selecteren kies kiezen voer invoeren open openen sluiten bekijk bekijken toevoegen
voeg verwijder verwijderen bewerken wijzigen opslaan annuleren maken maak gebruik gebruiken vinden
nieuw nieuwe beschikbaar vandaag morgen gisteren twee drie bedankt alstublieft`,
	},
	"sv": {
		never: `en ett den det de och eller men att som om när var vad vem hur varför jag du han hon vi ni mig dig sig oss er dem
min mitt mina din ditt dina sin sitt sina vår vårt våra denna detta dessa är var vara varit har hade ha blir blev bli
kan kunde ska skulle måste vill får i på av till från med utan för under över mellan efter innan mot inte ingen inget
ja nej också bara mer mindre mycket alla allt varje andra annan här där nu då alltid aldrig igen
klicka tryck välj ange öppna stäng visa lägg ta bort redigera ändra spara avbryt skapa använd ny nytt nya`,
	},
	"da": {
		never: `en et den det de og eller men at som om når hvor hvad hvem hvordan hvorfor jeg du han hun vi i mig dig sig os jer
dem min mit mine din dit dine sin sit sine vores denne dette disse er var være været har havde have bliver blev blive
kan kunne skal skulle må vil på af til fra med uden for under over mellem efter før mod ikke ingen intet ja nej også
kun mere mindre meget alle alt hver andre anden her der nu da altid aldrig igen
klik tryk vælg angiv åbn luk vis tilføj fjern slet rediger ændr gem annuller opret brug ny nyt nye`,
	},
	"nb": {
		never: `en et ei den det de og eller men at som om når hvor hva hvem hvordan hvorfor jeg du han hun vi dere meg deg seg
oss dem min mitt mine din ditt dine sin sitt sine vår vårt våre denne dette disse er var være vært har hadde ha blir
ble bli kan kunne skal skulle må vil i på av til fra med uten for under over mellom etter før mot ikke ingen ja nei
også bare mer mindre mye alle alt hver andre annen her der nå da alltid aldri igjen
klikk trykk velg angi åpne lukk vis legg fjern slett rediger endre lagre avbryt opprett bruk ny nytt nye`,
	},
	"pl": {
		never: `i a oraz lub albo ale że jeśli jeżeli gdy kiedy gdzie co kto jak dlaczego który która które których ja ty on ona
ono my wy oni one mnie mi ci cię go mu ją jej ich im nas was nam wam się siebie mój moja moje twój twoja twoje swój
swoje nasz nasza wasz ten ta to te tego tej tym tych jest są był była było były być będzie będą ma mają mieć może mogą
możesz można musi musisz należy chcesz w we z ze na do od po za przez przy pod nad dla bez o u przed między nie tak
też także tylko już jeszcze bardziej więcej mniej bardzo wszystkie wszystko każdy każda inne inny tu tam teraz zawsze
nigdy kliknij naciśnij wybierz wpisz wprowadź otwórz zamknij pokaż dodaj usuń edytuj zmień zapisz anuluj utwórz użyj
nowy nowa nowe`,
	},
	"zh": {
		never: `的 了 是 在 和 与 或 及 而 但 但是 因为 所以 如果 我 我们 你 你们 您 他 她 它 他们 这 那 这个 那个 这些 那些 哪 什么
怎么 如何 为什么 谁 有 没有 没 不 不是 是否 也 都 就 还 又 再 很 更 最 太 只 被 把 将 从 到 向 对 对于 为 为了 以 以及 用 使用
可以 可 能 能够 会 要 需要 应 应该 必须 请 点击 单击 选择 输入 打开 关闭 查看 显示 添加 删除 编辑 更改 保存 取消 创建 吗 吧 呢 啊
个 些 每 各 其 其他 中 上 下 里 内 外 前 后 时 之 所 并 并且 已 已经 正在 现在 新 一 一个 两 两个 的 得 地 着 过 來 这里 那里
與 個 這 們 對 為 會 請 點擊 選擇 輸入 開啟 關閉 檢視 顯示 新增 刪除 編輯 變更 儲存 取消 建立 您的 你的 我的`,
	},
	"th": {
		never: `และ หรือ แต่ ที่ ซึ่ง อัน ของ ใน บน จาก ถึง ให้ ได้ เป็น คือ มี ไม่ ไม่มี ไม่ได้ จะ ต้อง แล้ว ก็ กับ แก่ โดย เพื่อ
เพราะ ถ้า หาก เมื่อ คุณ ฉัน ผม เรา เขา เธอ มัน นี้ นั้น นี่ นั่น อะไร ใคร อย่างไร ทำไม การ ความ ทุก แต่ละ อื่น อื่นๆ มาก น้อย
กว่า ที่สุด เท่านั้น ยัง อยู่ อีก ไป มา ขึ้น ลง ออก เข้า ใหม่ โปรด กรุณา คลิก แตะ เลือก ป้อน เปิด ปิด ดู แสดง เพิ่ม ลบ แก้ไข
เปลี่ยน บันทึก ยกเลิก สร้าง ใช้ ค่ะ ครับ ด้วย ทั้ง ทั้งหมด หนึ่ง สอง`,
	},
}
