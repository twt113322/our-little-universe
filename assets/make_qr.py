import qrcode
url = 'https://twt113322.github.io/our-little-universe/'
qr = qrcode.QRCode(version=None, error_correction=qrcode.constants.ERROR_CORRECT_M, box_size=12, border=3)
qr.add_data(url)
qr.make(fit=True)
img = qr.make_image(fill_color='#21151c', back_color='#fff8fb')
img.save('assets/phone-qr.png')
print(url)
