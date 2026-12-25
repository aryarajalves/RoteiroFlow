import logging
from contextlib import asynccontextmanager
from datetime import timedelta

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.config import APP_NAME, APP_VERSION, CORS_ORIGINS, SEED_DEMO_DATA
from app.database import SessionLocal, now_local, run_auto_migrations
from app.models import Script, ScriptStatus, ScriptVersion
from app.routers import auth as auth_router
from app.routers import mcp as mcp_router
from app.routers import scripts as scripts_router
from app.routers import settings as settings_router
from app.routers import users as users_router
from app.services.auth_service import seed_super_admin
from app.services.webhook_service import get_or_create_webhook_setting

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
)
logger = logging.getLogger("roteiroflow.main")


def seed_demo_scripts() -> None:
    db = SessionLocal()
    try:
        seed_super_admin(db)
        get_or_create_webhook_setting(db)
        if not SEED_DEMO_DATA:
            return
        if db.query(Script).count() > 0:
            return

        today = now_local().date()
        now = now_local()

        demos = [
            Script(
                title="Reels — 3 erros que travam suas vendas no Instagram",
                body=(
                    "Você posta todo dia e mesmo assim ninguém compra?\n\n"
                    "O problema quase nunca é o algoritmo. São estes 3 erros:\n"
                    "1. Falar só do produto em vez da dor real.\n"
                    "2. Não ter gancho nos primeiros 3 segundos.\n"
                    "3. Esquecer de pedir uma ação clara no final.\n\n"
                    "Comenta 'ROTEIRO' que eu te envio o checklist completo."
                ),
                original_body=(
                    "Você posta todo dia e mesmo assim ninguém compra?\n\n"
                    "O problema quase nunca é o algoritmo. São estes 3 erros:\n"
                    "1. Falar só do produto em vez da dor real.\n"
                    "2. Não ter gancho nos primeiros 3 segundos.\n"
                    "3. Esquecer de pedir uma ação clara no final.\n\n"
                    "Comenta 'ROTEIRO' que eu te envio o checklist completo."
                ),
                status=ScriptStatus.pending_approval.value,
                is_urgent=True,
                publish_date=today + timedelta(days=1),
                last_edited_by="creator",
                created_at=now - timedelta(hours=2),
                updated_at=now - timedelta(hours=2),
            ),
            Script(
                title="Anúncio — Como sair do zero com criativos em vídeo",
                body=(
                    "Se você ainda gasta horas tentando escrever um único anúncio, para tudo.\n\n"
                    "Nossa equipe valida o roteiro com o especialista em minutos e já transforma "
                    "em criativo pronto para rodar tráfego.\n\n"
                    "Clique em Saiba Mais e veja o método passo a passo."
                ),
                original_body=(
                    "Se você ainda gasta dias tentando escrever um único anúncio, para tudo.\n\n"
                    "Nossa equipe cria o roteiro com IA e transforma em criativo pronto para rodar.\n\n"
                    "Clique em Saiba Mais e conheça agora."
                ),
                status=ScriptStatus.expert_edited.value,
                is_urgent=False,
                publish_date=today + timedelta(days=3),
                feedback_note="Ajustei 'dias' para 'horas' e deixei mais claro que o especialista valida antes de rodar.",
                last_edited_by="expert",
                created_at=now - timedelta(days=1),
                updated_at=now - timedelta(hours=4),
            ),
            Script(
                title="Carrossel — Estrutura de gancho que gera compartilhamento",
                body=(
                    "Slide 1: O gancho certo dobra seu alcance orgânico.\n"
                    "Slide 2: Comece com uma promessa específica e verificável.\n"
                    "Slide 3: Mostre o contraste entre o erro comum e a solução.\n"
                    "Slide 4: Feche com CTA de salvamento."
                ),
                original_body=(
                    "Slide 1: O gancho certo dobra seu alcance orgânico.\n"
                    "Slide 2: Comece com uma promessa específica e verificável.\n"
                    "Slide 3: Mostre o contraste entre o erro comum e a solução.\n"
                    "Slide 4: Feche com CTA de salvamento."
                ),
                status=ScriptStatus.approved.value,
                is_urgent=False,
                publish_date=today + timedelta(days=5),
                last_edited_by="creator",
                created_at=now - timedelta(days=2),
                updated_at=now - timedelta(days=1),
                approved_at=now - timedelta(days=1),
            ),
            Script(
                title="Reels — Bastidor da nossa rotina de produção de conteúdo",
                body=(
                    "Antes a gente levava 4 dias só esperando aprovação de texto no Drive.\n\n"
                    "Hoje cada roteiro cai direto na fila, o expert revisa em 2 minutos "
                    "e a automação já dispara a criação do criativo.\n\n"
                    "Compartilha com alguém que também sofre com aprovação lenta."
                ),
                original_body=(
                    "Antes a gente levava 4 dias só esperando aprovação de texto no Drive.\n\n"
                    "Hoje cada roteiro cai direto na fila, o expert revisa em 2 minutos "
                    "e a automação já dispara a criação do criativo.\n\n"
                    "Compartilha com alguém que também sofre com aprovação lenta."
                ),
                status=ScriptStatus.pending_approval.value,
                is_urgent=False,
                publish_date=today + timedelta(days=7),
                last_edited_by="creator",
                created_at=now - timedelta(days=3),
                updated_at=now - timedelta(days=3),
            ),
        ]

        for s in demos:
            db.add(s)
            db.flush()
            db.add(
                ScriptVersion(
                    script_id=s.id,
                    version_number=1,
                    author_role="creator",
                    title=s.title,
                    body=s.original_body,
                    summary="Roteiro criado",
                    created_at=s.created_at,
                )
            )
            if s.status == ScriptStatus.expert_edited.value:
                db.add(
                    ScriptVersion(
                        script_id=s.id,
                        version_number=2,
                        author_role="expert",
                        title=s.title,
                        body=s.body,
                        summary="Editado pelo expert (aguardando revisão do criador)",
                        created_at=s.updated_at,
                    )
                )
        db.commit()
        logger.info("Dados de demonstração criados com sucesso (%s roteiros).", len(demos))
    except Exception as exc:
        db.rollback()
        logger.exception("Erro ao popular dados de demonstração: %s", exc)
    finally:
        db.close()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    run_auto_migrations()
    seed_demo_scripts()
    yield


app = FastAPI(title=APP_NAME, version=APP_VERSION, lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    logger.exception(
        "Erro não tratado em %s %s: %s",
        request.method,
        request.url.path,
        exc,
    )
    return JSONResponse(
        status_code=500,
        content={"detail": "Erro interno do servidor. Tente novamente mais tarde."},
    )


@app.get("/api/health")
def health_check():
    return {"status": "ok", "app": APP_NAME, "version": APP_VERSION}


app.include_router(auth_router.router)
app.include_router(mcp_router.router)
app.include_router(users_router.router)
app.include_router(scripts_router.router)
app.include_router(settings_router.router)
