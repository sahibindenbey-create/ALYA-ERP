-- Ürünün sevk şekli: ambalaj, ambalaj içi adet ve indirme ekipmanı
IF OBJECT_ID(N'dbo.UrunSevk', N'U') IS NULL
CREATE TABLE dbo.UrunSevk (
  CompanyId INT NOT NULL,
  UrunId INT NOT NULL,
  SevkSekli NVARCHAR(20) NOT NULL,
  AmbalajAdedi DECIMAL(18,2) NULL,
  IndirmeSekli NVARCHAR(20) NULL,
  PRIMARY KEY (CompanyId, UrunId)
);
