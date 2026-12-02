/* 051 - Pazaryeri stok gönderim durumu (kanal + barkod başına son gönderilen miktar)
   Amaç: yalnızca DEĞİŞEN stokları göndermek (Trendyol aynı isteği 15 dk içinde tekrar kabul etmez) ve
   gönderilen toplu işlemlerin (batchRequestId) sonucunu izlemek.
   Tekrar çalıştırılabilir. Mevcut tablolara dokunmaz. Satır düzeyi güvenlik (RLS) politikası 044 ile aynı kalıpta eklenir. */
SET NOCOUNT ON;
SET XACT_ABORT ON;

IF OBJECT_ID(N'dbo.PazaryeriKanallariV2',N'U') IS NULL
 THROW 55101,N'dbo.PazaryeriKanallariV2 bulunamadı. Önce 027 migrationı çalıştırılmalıdır.',1;
IF OBJECT_ID(N'dbo.fn_CompanyIsolationPredicate',N'IF') IS NULL
 THROW 55102,N'dbo.fn_CompanyIsolationPredicate bulunamadı. Önce 044 migrationı çalıştırılmalıdır.',1;
GO

IF OBJECT_ID(N'dbo.PazaryeriStokDurumuV2',N'U') IS NULL
BEGIN
 CREATE TABLE dbo.PazaryeriStokDurumuV2(
  DurumId BIGINT IDENTITY PRIMARY KEY,
  CompanyId INT NOT NULL CONSTRAINT DF_PazaryeriStokDurumuV2_Company DEFAULT (ISNULL(TRY_CONVERT(INT, SESSION_CONTEXT(N'CompanyId')), 1)),
  KanalId BIGINT NOT NULL,
  HariciBarkod NVARCHAR(120) NOT NULL,
  GonderilenMiktar INT NOT NULL,
  Durum NVARCHAR(20) NOT NULL CONSTRAINT DF_PazaryeriStokDurumuV2_Durum DEFAULT N'Gönderildi',
  BatchRequestId NVARCHAR(100) NULL,
  HataMesaji NVARCHAR(1000) NULL,
  GonderimTarihi DATETIME2(3) NOT NULL CONSTRAINT DF_PazaryeriStokDurumuV2_Gonderim DEFAULT SYSUTCDATETIME(),
  UpdatedAt DATETIME2(3) NOT NULL CONSTRAINT DF_PazaryeriStokDurumuV2_Updated DEFAULT SYSUTCDATETIME(),
  CONSTRAINT UQ_PazaryeriStokDurumuV2 UNIQUE(CompanyId,KanalId,HariciBarkod),
  CONSTRAINT CK_PazaryeriStokDurumuV2_Durum CHECK(Durum IN (N'Gönderildi',N'Başarılı',N'Hatalı')),
  CONSTRAINT CK_PazaryeriStokDurumuV2_Miktar CHECK(GonderilenMiktar>=0),
  CONSTRAINT FK_PazaryeriStokDurumuV2_Kanal FOREIGN KEY(KanalId) REFERENCES dbo.PazaryeriKanallariV2(KanalId),
  CONSTRAINT FK_PazaryeriStokDurumuV2_Company FOREIGN KEY(CompanyId) REFERENCES dbo.Sirketler(CompanyId));
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID(N'dbo.PazaryeriStokDurumuV2') AND name=N'IX_PazaryeriStokDurumuV2_Batch')
 CREATE INDEX IX_PazaryeriStokDurumuV2_Batch ON dbo.PazaryeriStokDurumuV2(CompanyId,KanalId,Durum,BatchRequestId);
GO

IF NOT EXISTS (SELECT 1 FROM sys.security_policies WHERE name=N'RLS_Reconciled_044_PazaryeriStokDurumuV2')
 EXEC(N'CREATE SECURITY POLICY dbo.RLS_Reconciled_044_PazaryeriStokDurumuV2
   ADD FILTER PREDICATE dbo.fn_CompanyIsolationPredicate(CompanyId) ON dbo.PazaryeriStokDurumuV2,
   ADD BLOCK PREDICATE dbo.fn_CompanyIsolationPredicate(CompanyId) ON dbo.PazaryeriStokDurumuV2 AFTER INSERT,
   ADD BLOCK PREDICATE dbo.fn_CompanyIsolationPredicate(CompanyId) ON dbo.PazaryeriStokDurumuV2 AFTER UPDATE
   WITH (STATE = ON);');
GO

SELECT OBJECT_ID(N'dbo.PazaryeriStokDurumuV2') AS TabloId,
       CASE WHEN EXISTS (SELECT 1 FROM sys.security_policies WHERE name=N'RLS_Reconciled_044_PazaryeriStokDurumuV2') THEN 1 ELSE 0 END AS RlsVar;
PRINT N'051 pazaryeri stok gönderim durumu tamamlandı.';
GO
