package pk.paanialert.app

import android.content.res.Configuration
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.*
import androidx.activity.enableEdgeToEdge
import androidx.compose.animation.*
import androidx.compose.animation.core.tween
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.*
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.*
import androidx.compose.ui.res.*
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.*
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.ViewModelProvider
import androidx.navigation.compose.*
import java.util.Locale

val Blue=Color(0xff84dcff)
val Panel=Color(0xff141518)
val Edge=Color(0xff292b30)
val Muted=Color(0xffabb1bc)
val LocalModel=staticCompositionLocalOf<Model>{error("No model")}
class MainActivity:ComponentActivity(){
    private val model by lazy { ViewModelProvider(this,object:ViewModelProvider.Factory{
        @Suppress("UNCHECKED_CAST")
        override fun <T:androidx.lifecycle.ViewModel> create(modelClass:Class<T>):T=Model(application as PaaniApp) as T
    })[Model::class.java] }
    override fun onCreate(savedInstanceState:Bundle?){
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent{
            val m=model
            val s by m.ui.collectAsStateWithLifecycle()
            LaunchedEffect(s.who?.id){
                if(s.who!=null && intent.getBooleanExtra("open_alerts",false)){
                    intent.removeExtra("open_alerts")
                    m.tab("Alerts")
                }
            }
            val ctx=LocalContext.current
            val cfg=LocalConfiguration.current
            val local=remember(ctx,cfg,s.urdu){
                val localized=ctx.createConfigurationContext(Configuration(cfg).apply{
                setLocale(if(s.urdu)Locale.forLanguageTag("ur-Latn") else Locale.ENGLISH)
                setLayoutDirection(Locale.ENGLISH)
                })
                object:android.content.ContextWrapper(ctx){
                    override fun getResources()=localized.resources
                }
            }
            MaterialTheme(colorScheme=darkColorScheme(primary=Blue,onPrimary=Color.Black,surface=Panel,background=Color.Black,
                onSurface=Color.White,onBackground=Color.White,outline=Muted,secondary=Blue)){
                Surface(Modifier.fillMaxSize(),color=Color.Black){
                    CompositionLocalProvider(LocalContext provides local,LocalModel provides m,LocalLayoutDirection provides LayoutDirection.Ltr){
                        Box(Modifier.fillMaxSize().safeDrawingPadding().imePadding(),contentAlignment=Alignment.TopCenter){
                            Box(Modifier.widthIn(max=600.dp).fillMaxSize()){
                                if(s.loaded){
                                    if(s.who==null)Auth(m,s) else Workspace(m,s)
                                }
                                if(s.busy)LinearProgressIndicator(Modifier.align(Alignment.TopCenter).fillMaxWidth())
                                s.message?.let {msg->AlertDialog(onDismissRequest={m.notice(null)},title={Text("Paani Alert")},text={Text(msg)},confirmButton={TextButton({m.notice(null)}){Text("OK")}})}
                            }
                        }
                    }
                }
            }
        }
    }
    override fun onNewIntent(intent:android.content.Intent){
        super.onNewIntent(intent)
        if(intent.getBooleanExtra("open_alerts",false)&&model.s.who!=null)model.tab("Alerts")
    }
    override fun onStart(){super.onStart();model.active(true)}
    override fun onStop(){model.active(false);super.onStop()}
}

@Composable fun Glyph(drawable:Int,label:String?=null,tint:Color=Color.White,size:Int=23){
    Icon(painterResource(drawable),label,Modifier.size(size.dp),tint)
}
@Composable fun IconTap(drawable:Int,label:String,tint:Color=Color.White,click:()->Unit){
    IconButton(click,Modifier.size(48.dp).background(Panel.copy(alpha=.87f),CircleShape)){Glyph(drawable,label,tint)}
}
@Composable fun Title(text:String,size:Int=25){
    Text(text,fontSize=size.sp,lineHeight=(size+5).sp,letterSpacing=(-.7).sp,fontWeight=FontWeight.Bold)
}
@Composable fun Small(text:String,color:Color=Muted){Text(text,color=color,fontSize=13.sp,lineHeight=18.sp)}
@Composable fun Top(title:String,back:(()->Unit)?=null,end:@Composable ()->Unit={}){
    Row(Modifier.fillMaxWidth().padding(vertical=4.dp),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(12.dp)){
        if(back!=null)IconTap(R.drawable.ic_arrowleft,"Back",click=back)
        Box(Modifier.weight(1f)){Title(title,if(back!=null)21 else 28)}
        end()
    }
}
@Composable fun Action(text:String,modifier:Modifier=Modifier,secondary:Boolean=false,enabled:Boolean=true,icon:Int?=null,click:()->Unit){
    Button(click,modifier.fillMaxWidth().heightIn(min=54.dp),enabled=enabled,shape=RoundedCornerShape(17.dp),
        colors=ButtonDefaults.buttonColors(containerColor=if(secondary)Panel else Blue,contentColor=if(secondary)Color.White else Color.Black),
        border=if(secondary)BorderStroke(1.dp,Edge) else null,contentPadding=PaddingValues(horizontal=12.dp,vertical=12.dp)){
        if(icon!=null){Glyph(icon,null,LocalContentColor.current);Spacer(Modifier.width(9.dp))}
        Text(text,fontSize=16.sp,fontWeight=FontWeight.SemiBold)
    }
}
@Composable fun Stack(body:@Composable ColumnScope.()->Unit){
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal=19.dp,vertical=12.dp),
        verticalArrangement=Arrangement.spacedBy(14.dp),content=body)
}
@Composable fun Tile(modifier:Modifier=Modifier,click:(()->Unit)?=null,body:@Composable ColumnScope.()->Unit){
    val shape=RoundedCornerShape(18.dp)
    Column(modifier.fillMaxWidth().clip(shape).background(Panel).border(1.dp,Edge,shape)
        .then(if(click==null)Modifier else Modifier.clickable(onClick=click)).padding(14.dp),verticalArrangement=Arrangement.spacedBy(9.dp),content=body)
}
@Composable fun Line(key:String,value:String){
    Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(8.dp),verticalAlignment=Alignment.CenterVertically){
        Box(Modifier.weight(1f)){Small(key)}
        Box(Modifier.weight(1.5f),contentAlignment=Alignment.CenterEnd){Text(value,fontSize=14.sp,fontWeight=FontWeight.Medium)}
    }
}
@Composable fun Brand(){Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(8.dp)){
    Image(painterResource(R.drawable.mark),null,Modifier.size(28.dp,34.dp));Title("Paani Alert",22)
}}
@Composable fun Auth(m:Model,s:Screen){
    var mode by rememberSaveable {mutableStateOf("login")}
    var email by rememberSaveable {mutableStateOf("")}
    var name by rememberSaveable {mutableStateOf("")}
    var password by remember(mode) {mutableStateOf("")}
    val debug=mode=="debug"
    Stack{
        Brand()
        Image(painterResource(R.drawable.water),null,Modifier.fillMaxWidth().height(180.dp),contentScale=androidx.compose.ui.layout.ContentScale.Crop)
        if(m.app.sessions.configured||debug){
            val label=when(mode){"debug"->"Local access token";"signup"->stringResource(R.string.signup);"reset"->"Send reset email";else->stringResource(R.string.signin)}
            Title(label)
            if(mode=="signup")OutlinedTextField(name,{name=it.take(60)},Modifier.fillMaxWidth(),singleLine=true,label={Text("Name")})
            if(!debug)OutlinedTextField(email,{email=it},Modifier.fillMaxWidth(),singleLine=true,label={Text("Email")})
            if(mode!="reset")OutlinedTextField(password,{password=it},Modifier.fillMaxWidth(),singleLine=true,label={Text(if(debug)"Bearer token" else "Password")},visualTransformation=PasswordVisualTransformation())
            val valid=(debug||android.util.Patterns.EMAIL_ADDRESS.matcher(email.trim()).matches())&&(mode=="reset"||password.length>=6)&&(mode!="signup"||name.isNotBlank())
            Action(if(debug)"Connect" else label,enabled=valid&&!s.busy){m.sign(mode,email,password,name)}
            if(mode=="login"){
                TextButton({mode="signup"}){Text(stringResource(R.string.signup))}
                TextButton({mode="reset"}){Text("Forgot password?")}
            }else TextButton({mode="login"}){Text("Back")}
        }else {
            Title("Welcome to Paani Alert")
            Small("Connect with a local test account or explore the demo. Email sign-in needs a configured Supabase project.")
        }
        if(BuildConfig.DEBUG && !debug){
            Action("Explore demo",secondary=m.app.sessions.configured,enabled=!s.busy){m.demo()}
            TextButton({mode="debug"}){Text("Use a local access token")}
        }
        TextButton({m.setting(true)}){Text(if(s.urdu)"English" else "Roman Urdu")}
    }
}
@Composable fun Workspace(m:Model,s:Screen){
    val who=s.who?:return
    val nav=rememberNavController()
    val routes=listOf("main","detail","camera","qr","locate","review","settings","inbox")
    val current by nav.currentBackStackEntryAsState()
    LaunchedEffect(s.route,who.id){
        if(nav.currentDestination?.route!=s.route)nav.navigate(s.route){popUpTo("main");launchSingleTop=true}
    }
    Column(Modifier.fillMaxSize()){
        if(who.role!="citizen")Row(Modifier.fillMaxWidth().padding(horizontal=18.dp),verticalAlignment=Alignment.CenterVertically){
            Small((if(who.demo)"DEMO  ·  " else "")+if(who.role=="tech")"Technician" else "Admin",Blue)
            Spacer(Modifier.weight(1f))
            if(!who.demo) PhoneActions(m,s,who)
            TextButton({m.route("settings")}){Text("Settings")}
        }
        if(s.notice!=null||!s.network)TextButton({m.refresh(true)},Modifier.fillMaxWidth()){
            Text(if(!s.network)"Offline · "+stringResource(R.string.waiting) else s.notice.orEmpty())
        }
        NavHost(nav,"main",Modifier.weight(1f),enterTransition={fadeIn(tween(if(s.still)0 else 160))},exitTransition={ExitTransition.None}){
            routes.forEach {name-> composable(name){
                when(name){
                    "main"->when(s.tab){
                        "Home"->Home(m,s)
                        "Profile"->Profile(m,s)
                        "Alerts"->Inbox(m,s)
                        "Team"->Team(m,s)
                        "Overview"->Overview(m,s)
                        else->Reports(m,s)
                    }
                    "detail"->s.detail?.let {Detail(m,s,it)}
                    "camera","qr"->Capture(m,s,name=="qr")
                    "review"->Review(m,s)
                    "locate"->Locate(m,s)
                    "settings"->Profile(m,s)
                    "inbox"->Inbox(m,s)
                }
            }}
        }
        if(s.route in listOf("main","detail")){
            HorizontalDivider(color=Edge)
            Row(Modifier.fillMaxWidth().padding(vertical=6.dp)){
                tabs(who.role).forEach{t->
                    val tint=if(s.tab==t)Blue else Muted
                    val icon=when(t){"Overview","Home"->R.drawable.ic_house;"Team","Profile"->R.drawable.ic_userround;"Alerts"->R.drawable.ic_bell;else->R.drawable.ic_clipboardlist}
                    val label=when(t){"Home"->stringResource(R.string.home);"Alerts"->stringResource(R.string.alerts);"Profile"->stringResource(R.string.profile);else->t}
                    Column(Modifier.weight(1f).heightIn(min=55.dp).clickable {m.tab(t)},verticalArrangement=Arrangement.Center,horizontalAlignment=Alignment.CenterHorizontally){
                        Glyph(icon,null,tint)
                        Text(label,color=tint,fontSize=11.sp,lineHeight=16.sp)
                    }
                }
            }
        }
    }
    BackHandler(s.route!="main"||s.tab!=tabs(who.role).first()){if(s.route!="main")m.back() else m.tab(tabs(who.role).first())}
    if(s.prompt!=null)WorkerPrompt(m,s.prompt)
}
