/* 050 - KolayBi irsaliyeleri için external id (idempotent senkron) ve faturalar için iade işareti
   - dbo.Irsaliyeler.KolaybiExternalId + (CompanyId, KolaybiExternalId) üzerinde filtreli UNIQUE indeks
   - dbo.Faturalar.IadeMi (sale_return_invoice / purchase_return_invoice için 1)
   Tekrar çalıştırılabilir (idempotent). Veri silmez/değiştirmez; yeni kolonlar mevcut satırlarda NULL / 0 başlar.
   Mevcut satırların KolaybiExternalId / IadeMi değerleri bir sonraki KolayBi senkronunda kendiliğinden dolar. */
SET NOCOUNT ON;
SET XACT_ABORT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;

IF DB_NAME() <> N'myERP'
 PRINT N'UYARI: Aktif veritabanı '+QUOTENAME(DB_NAME())+N'. Beklenen veritabanı [myERP].';

IF OBJECT_ID(N'dbo.Irsaliyeler',N'U') IS NULL
 THROW 55001,N'dbo.Irsaliyeler bulunamadı. Önce fatura/irsaliye migrationları çalıştırılmalıdır.',1;
IF OBJECT_ID(N'dbo.Faturalar',N'U') IS NULL
 THROW 55002,N'dbo.Faturalar bulunamadı. Önce fatura migrationları çalıştırılmalıdır.',1;

BEGIN TRY
 BEGIN TRAN;
 IF COL_LENGTH(N'dbo.Irsaliyeler',N'KolaybiExternalId') IS NULL
  ALTER TABLE dbo.Irsaliyeler ADD KolaybiExternalId NVARCHAR(255) NULL;
 IF COL_LENGTH(N'dbo.Faturalar',N'IadeMi') IS NULL
  ALTER TABLE dbo.Faturalar ADD IadeMi BIT NOT NULL CONSTRAINT DF_Faturalar_IadeMi_050 DEFAULT(0) WITH VALUES;
 COMMIT;
END TRY
BEGIN CATCH
 IF @@TRANCOUNT>0 ROLLBACK;
 THROW;
END CATCH;
GO

/* Yeni kolon aynı batch'te referans edilemediği için indeks ayrı batch'te kurulur. */
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID(N'dbo.Irsaliyeler') AND name=N'UX_Irsaliyeler_Company_KolaybiExternal')
 CREATE UNIQUE INDEX UX_Irsaliyeler_Company_KolaybiExternal ON dbo.Irsaliyeler(CompanyId,KolaybiExternalId) WHERE KolaybiExternalId IS NOT NULL;
GO

SELECT COL_LENGTH(N'dbo.Irsaliyeler',N'KolaybiExternalId') AS IrsaliyeExternalIdKolonUzunlugu,
       COL_LENGTH(N'dbo.Faturalar',N'IadeMi') AS FaturaIadeMiKolonUzunlugu,
       CASE WHEN EXISTS (SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID(N'dbo.Irsaliyeler') AND name=N'UX_Irsaliyeler_Company_KolaybiExternal') THEN 1 ELSE 0 END AS IrsaliyeUniqueIndeksVar;
PRINT N'050 KolayBi irsaliye external id ve fatura iade işareti tamamlandı.';
GO
