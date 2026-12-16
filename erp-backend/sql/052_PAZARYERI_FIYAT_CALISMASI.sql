/* 052 - Pazaryeri fiyat çalışması (E-TİCARET_FİYAT_ÇALIŞMASI) tabloları
   - dbo.PazaryeriFiyatAyarlariV2   : pazaryeri (KanalKodu) başına komisyon tabanı, stopaj, iade payı, platform ücreti, ek kesintiler
   - dbo.PazaryeriFiyatUrunleriV2   : pazaryeri x ürün satış fiyatı, KDV, komisyon oranı, desi, (opsiyonel) maliyet
   - dbo.PazaryeriKargoTutarlariV2  : pazaryeri x ürün x kargo firması tutarı (KDV hariç)
   KanalKodu metindir ve PazaryeriKanallariV2'ye bağlı değildir (çalışmada olup ERP'de kanalı açılmamış pazaryerleri de tutulabilsin diye).
   Tekrar çalıştırılabilir; mevcut tablolara dokunmaz; 044'teki RLS kalıbını kullanır. */
SET NOCOUNT ON;
SET XACT_ABORT ON;

IF OBJECT_ID(N'dbo.Sirketler',N'U') IS NULL
 THROW 55201,N'dbo.Sirketler bulunamadı.',1;
IF OBJECT_ID(N'dbo.fn_CompanyIsolationPredicate',N'IF') IS NULL
 THROW 55202,N'dbo.fn_CompanyIsolationPredicate bulunamadı. Önce 044 migrationı çalıştırılmalıdır.',1;
GO

IF OBJECT_ID(N'dbo.PazaryeriFiyatAyarlariV2',N'U') IS NULL
BEGIN
 CREATE TABLE dbo.PazaryeriFiyatAyarlariV2(
  AyarId BIGINT IDENTITY PRIMARY KEY,
  CompanyId INT NOT NULL CONSTRAINT DF_PazaryeriFiyatAyarlariV2_Company DEFAULT (ISNULL(TRY_CONVERT(INT, SESSION_CONTEXT(N'CompanyId')), 1)),
  KanalKodu NVARCHAR(40) NOT NULL,
  KanalAdi NVARCHAR(100) NULL,
  KomisyonTabani NVARCHAR(10) NULL,           -- KDV_HARIC | KDV_DAHIL | NULL (belirsiz: hesap eksik veri döner)
  StopajOrani DECIMAL(9,4) NOT NULL CONSTRAINT DF_PazaryeriFiyatAyarlariV2_Stopaj DEFAULT 0,
  IadeOrani DECIMAL(9,4) NOT NULL CONSTRAINT DF_PazaryeriFiyatAyarlariV2_Iade DEFAULT 0,
  HizmetKdvOrani DECIMAL(9,4) NOT NULL CONSTRAINT DF_PazaryeriFiyatAyarlariV2_HizmetKdv DEFAULT 20,
  PlatformUcreti DECIMAL(18,4) NULL,          -- NULL = platform ücreti yok
  PlatformUcretiKdvDahil BIT NOT NULL CONSTRAINT DF_PazaryeriFiyatAyarlariV2_PlatformKdv DEFAULT 0,
  GiderKdvIndirilebilir BIT NOT NULL CONSTRAINT DF_PazaryeriFiyatAyarlariV2_GiderKdv DEFAULT 0,
  KargoFirmasi NVARCHAR(60) NULL,
  EkKesintilerJson NVARCHAR(MAX) NULL,        -- [{"ad":"...","oran":1.0}] veya [{"ad":"...","tutar":5,"kdvDahilMi":false}]
  Notlar NVARCHAR(1000) NULL,
  CreatedAt DATETIME2(3) NOT NULL CONSTRAINT DF_PazaryeriFiyatAyarlariV2_Created DEFAULT SYSUTCDATETIME(),
  UpdatedAt DATETIME2(3) NOT NULL CONSTRAINT DF_PazaryeriFiyatAyarlariV2_Updated DEFAULT SYSUTCDATETIME(),
  CONSTRAINT UQ_PazaryeriFiyatAyarlariV2 UNIQUE(CompanyId,KanalKodu),
  CONSTRAINT CK_PazaryeriFiyatAyarlariV2_Taban CHECK(KomisyonTabani IS NULL OR KomisyonTabani IN (N'KDV_HARIC',N'KDV_DAHIL')),
  CONSTRAINT CK_PazaryeriFiyatAyarlariV2_Oranlar CHECK(StopajOrani>=0 AND StopajOrani<100 AND IadeOrani>=0 AND IadeOrani<=100 AND HizmetKdvOrani>=0 AND HizmetKdvOrani<=100),
  CONSTRAINT CK_PazaryeriFiyatAyarlariV2_Platform CHECK(PlatformUcreti IS NULL OR PlatformUcreti>=0),
  CONSTRAINT CK_PazaryeriFiyatAyarlariV2_Json CHECK(EkKesintilerJson IS NULL OR ISJSON(EkKesintilerJson)=1),
  CONSTRAINT FK_PazaryeriFiyatAyarlariV2_Company FOREIGN KEY(CompanyId) REFERENCES dbo.Sirketler(CompanyId));
END;
GO

IF OBJECT_ID(N'dbo.PazaryeriFiyatUrunleriV2',N'U') IS NULL
BEGIN
 CREATE TABLE dbo.PazaryeriFiyatUrunleriV2(
  FiyatUrunId BIGINT IDENTITY PRIMARY KEY,
  CompanyId INT NOT NULL CONSTRAINT DF_PazaryeriFiyatUrunleriV2_Company DEFAULT (ISNULL(TRY_CONVERT(INT, SESSION_CONTEXT(N'CompanyId')), 1)),
  KanalKodu NVARCHAR(40) NOT NULL,
  UrunKodu NVARCHAR(60) NOT NULL,
  UrunAdi NVARCHAR(200) NULL,
  Desi DECIMAL(12,4) NULL,
  ListeFiyatiKdvDahil DECIMAL(18,4) NULL,
  SatisFiyatiKdvDahil DECIMAL(18,4) NOT NULL,
  KdvOrani DECIMAL(9,4) NOT NULL,
  KomisyonOrani DECIMAL(9,4) NOT NULL,
  BirimMaliyetKdvHaric DECIMAL(18,4) NULL,    -- NULL = bilinmiyor (net kâr hesaplanmaz)
  CreatedAt DATETIME2(3) NOT NULL CONSTRAINT DF_PazaryeriFiyatUrunleriV2_Created DEFAULT SYSUTCDATETIME(),
  UpdatedAt DATETIME2(3) NOT NULL CONSTRAINT DF_PazaryeriFiyatUrunleriV2_Updated DEFAULT SYSUTCDATETIME(),
  CONSTRAINT UQ_PazaryeriFiyatUrunleriV2 UNIQUE(CompanyId,KanalKodu,UrunKodu),
  CONSTRAINT CK_PazaryeriFiyatUrunleriV2_Degerler CHECK(SatisFiyatiKdvDahil>0 AND KdvOrani>=0 AND KdvOrani<=100 AND KomisyonOrani>=0 AND KomisyonOrani<100 AND (Desi IS NULL OR Desi>=0) AND (BirimMaliyetKdvHaric IS NULL OR BirimMaliyetKdvHaric>=0)),
  CONSTRAINT FK_PazaryeriFiyatUrunleriV2_Company FOREIGN KEY(CompanyId) REFERENCES dbo.Sirketler(CompanyId));
END;
GO

IF OBJECT_ID(N'dbo.PazaryeriKargoTutarlariV2',N'U') IS NULL
BEGIN
 CREATE TABLE dbo.PazaryeriKargoTutarlariV2(
  KargoTutarId BIGINT IDENTITY PRIMARY KEY,
  CompanyId INT NOT NULL CONSTRAINT DF_PazaryeriKargoTutarlariV2_Company DEFAULT (ISNULL(TRY_CONVERT(INT, SESSION_CONTEXT(N'CompanyId')), 1)),
  KanalKodu NVARCHAR(40) NOT NULL,
  UrunKodu NVARCHAR(60) NOT NULL,
  KargoFirmasi NVARCHAR(60) NOT NULL,
  TutarKdvHaric DECIMAL(18,4) NOT NULL,
  UpdatedAt DATETIME2(3) NOT NULL CONSTRAINT DF_PazaryeriKargoTutarlariV2_Updated DEFAULT SYSUTCDATETIME(),
  CONSTRAINT UQ_PazaryeriKargoTutarlariV2 UNIQUE(CompanyId,KanalKodu,UrunKodu,KargoFirmasi),
  CONSTRAINT CK_PazaryeriKargoTutarlariV2_Tutar CHECK(TutarKdvHaric>=0),
  CONSTRAINT FK_PazaryeriKargoTutarlariV2_Company FOREIGN KEY(CompanyId) REFERENCES dbo.Sirketler(CompanyId));
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.security_policies WHERE name=N'RLS_Reconciled_044_PazaryeriFiyatAyarlariV2')
 EXEC(N'CREATE SECURITY POLICY dbo.RLS_Reconciled_044_PazaryeriFiyatAyarlariV2
   ADD FILTER PREDICATE dbo.fn_CompanyIsolationPredicate(CompanyId) ON dbo.PazaryeriFiyatAyarlariV2,
   ADD BLOCK PREDICATE dbo.fn_CompanyIsolationPredicate(CompanyId) ON dbo.PazaryeriFiyatAyarlariV2 AFTER INSERT,
   ADD BLOCK PREDICATE dbo.fn_CompanyIsolationPredicate(CompanyId) ON dbo.PazaryeriFiyatAyarlariV2 AFTER UPDATE
   WITH (STATE = ON);');
GO
IF NOT EXISTS (SELECT 1 FROM sys.security_policies WHERE name=N'RLS_Reconciled_044_PazaryeriFiyatUrunleriV2')
 EXEC(N'CREATE SECURITY POLICY dbo.RLS_Reconciled_044_PazaryeriFiyatUrunleriV2
   ADD FILTER PREDICATE dbo.fn_CompanyIsolationPredicate(CompanyId) ON dbo.PazaryeriFiyatUrunleriV2,
   ADD BLOCK PREDICATE dbo.fn_CompanyIsolationPredicate(CompanyId) ON dbo.PazaryeriFiyatUrunleriV2 AFTER INSERT,
   ADD BLOCK PREDICATE dbo.fn_CompanyIsolationPredicate(CompanyId) ON dbo.PazaryeriFiyatUrunleriV2 AFTER UPDATE
   WITH (STATE = ON);');
GO
IF NOT EXISTS (SELECT 1 FROM sys.security_policies WHERE name=N'RLS_Reconciled_044_PazaryeriKargoTutarlariV2')
 EXEC(N'CREATE SECURITY POLICY dbo.RLS_Reconciled_044_PazaryeriKargoTutarlariV2
   ADD FILTER PREDICATE dbo.fn_CompanyIsolationPredicate(CompanyId) ON dbo.PazaryeriKargoTutarlariV2,
   ADD BLOCK PREDICATE dbo.fn_CompanyIsolationPredicate(CompanyId) ON dbo.PazaryeriKargoTutarlariV2 AFTER INSERT,
   ADD BLOCK PREDICATE dbo.fn_CompanyIsolationPredicate(CompanyId) ON dbo.PazaryeriKargoTutarlariV2 AFTER UPDATE
   WITH (STATE = ON);');
GO

SELECT (SELECT COUNT(*) FROM sys.security_policies WHERE name IN (N'RLS_Reconciled_044_PazaryeriFiyatAyarlariV2',N'RLS_Reconciled_044_PazaryeriFiyatUrunleriV2',N'RLS_Reconciled_044_PazaryeriKargoTutarlariV2')) AS RlsPolitikaSayisi,
       OBJECT_ID(N'dbo.PazaryeriFiyatAyarlariV2') AS Ayarlar, OBJECT_ID(N'dbo.PazaryeriFiyatUrunleriV2') AS Urunler, OBJECT_ID(N'dbo.PazaryeriKargoTutarlariV2') AS Kargo;
PRINT N'052 pazaryeri fiyat çalışması tabloları tamamlandı.';
GO
